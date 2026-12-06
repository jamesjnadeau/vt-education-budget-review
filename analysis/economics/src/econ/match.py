"""Comparison-town matching (`uv run econ match`).

For each closure case in registry/school-closures.yaml, find the Vermont towns
that look most like it *before* the closure and that kept an elementary school
throughout. The method is fixed (plan Task 10) and reproducible by script:

1. Features, from the 2000 census (SF1 age bands, SF3 income):
   ``log(total population)``, share under 18, share 65 and over,
   ``log(median household income, 1999 dollars)``.
2. Each feature is z-scored across every Vermont town that has all four.
3. Distance is plain Euclidean distance between the z-score vectors, equal weights.
4. The pool is the towns in the case's county or a county next to it, minus every
   town in a closure case (any status, joined towns included), minus every
   recent closure, minus every town with no elementary enrollment in some year
   of the case window.
5. The nearest five are the comparisons and the next five are reserves. Ties
   break by entity slug. Fewer than three candidates raises
   :class:`InsufficientComparisons`.
6. The user's decisions (``data/town-decisions.yaml``, see :mod:`econ.decisions`)
   are applied last. An override: a chosen town replaces one of the nearest five
   and the replaced town becomes a reserve. A removal: one comparison is taken
   out and nothing takes its place, so the case has fewer than five. It is not a
   reserve either; it is kept in the case's ``removed`` list with its distance,
   the reason and the pool check it had. Fewer than ``k_min`` comparisons left
   raises :class:`InsufficientComparisons`. Every pick says whether it is by
   distance or by user override, and the pool checks are computed after the
   swaps, so a poor match chosen on purpose still shows its warning.

A case with ``status: rejected`` in the registry is dropped from the study: it is
not matched and has no entry in the output. Its towns still count as closure
towns, so they stay out of every other case's pool.

A case that covers several towns (Granville-Hancock) is one point: counts are
summed over the towns and shares recomputed from the sums. Median income cannot
be summed, so it is the mean of the towns' medians weighted by households, an
approximation recorded in the output until the real combined median comes from
income brackets.
"""

from __future__ import annotations

import json
import math
import re
from pathlib import Path
from typing import Any

import polars as pl
import yaml

from . import decisions as decisions_mod
from . import load, provenance

ALGORITHM = "economics/comparison-towns"
ALGORITHM_VERSION = "1.2.0"

FEATURES = ("log_total", "under18_share", "age65plus_share", "log_median_hh_income")
RAW_FEATURES = ("total", "under18_share", "age65plus_share", "median_hh_income")
Z_COLUMNS = tuple("z_" + f for f in FEATURES)
FACTOR = 3
FEATURE_YEAR = 2000

# Census FIPS (3 digits) -> county name; the fourteen Vermont counties are fixed by the
# Bureau. Same table as tools/src/census/county.ts.
VT_COUNTIES = {
    "001": "Addison", "003": "Bennington", "005": "Caledonia", "007": "Chittenden", "009": "Essex",
    "011": "Franklin", "013": "Grand Isle", "015": "Lamoille", "017": "Orange", "019": "Orleans",
    "021": "Rutland", "023": "Washington", "025": "Windham", "027": "Windsor",
}

ADJACENCY_FILE = Path(__file__).parent / "data" / "vt-county-adjacency.yaml"

INCOME_SINGLE = "census_2000_sf3_median"
INCOME_COMBINED = (
    "household-weighted mean of the towns' 2000 SF3 median household incomes. An approximation: "
    "medians cannot be summed. The combined median will come from the summed income brackets later. "
    "A town's households are taken as its 2000 housing units minus its seasonal-use vacant units."
)


class InsufficientComparisons(Exception):
    """Fewer candidate towns than `k_min`: a case with too few comparisons is not shown."""


# --- geography ------------------------------------------------------------------


def county_of(geoid: str | None) -> str | None:
    """The Vermont county in a county-subdivision GEOID (10 digits, state 50), else None."""
    if not geoid or not re.fullmatch(r"\d{10}", geoid) or geoid[:2] != "50":
        return None
    return VT_COUNTIES.get(geoid[2:5])


def county_adjacency() -> dict[str, list[str]]:
    with ADJACENCY_FILE.open("r", encoding="utf-8") as fh:
        return yaml.safe_load(fh)["adjacent"]


def zone_counties(counties: list[str]) -> set[str]:
    """The given counties plus every county that borders one of them."""
    adj = county_adjacency()
    out = set(counties)
    for c in counties:
        out.update(adj[c])
    return out


# --- features -------------------------------------------------------------------

_TABLE_SCHEMA = {
    "entity": pl.Utf8,
    "county": pl.Utf8,
    "total": pl.Int64,
    "under18": pl.Int64,
    "age65plus": pl.Int64,
    "households": pl.Int64,
    "median_hh_income": pl.Float64,
    "under18_share": pl.Float64,
    "age65plus_share": pl.Float64,
    "log_total": pl.Float64,
    "log_median_hh_income": pl.Float64,
}


def town_table(dec: pl.DataFrame, year: int = FEATURE_YEAR) -> pl.DataFrame:
    """One row per town with every matching feature, from the decennial frame.

    A town without a population, an age band or a median income for `year` has no
    row: it cannot be placed on all four axes, and nothing is filled in for it.
    """
    d = dec.filter(pl.col("year") == year)
    d = d.filter(
        pl.col("total").is_not_null() & (pl.col("total") > 0)
        & pl.col("under5").is_not_null() & pl.col("a5_17").is_not_null() & pl.col("a65plus").is_not_null()
        & pl.col("median_hh_income").is_not_null() & (pl.col("median_hh_income") > 0)
    )
    if d.is_empty():
        return pl.DataFrame(schema=_TABLE_SCHEMA)
    out = d.select(
        "entity",
        pl.col("geoid").map_elements(county_of, return_dtype=pl.Utf8).alias("county"),
        "total",
        (pl.col("under5") + pl.col("a5_17")).alias("under18"),
        pl.col("a65plus").alias("age65plus"),
        (pl.col("housing_units") - pl.col("seasonal_vacant")).alias("households"),
        pl.col("median_hh_income").cast(pl.Float64),
    ).with_columns(
        (pl.col("under18") / pl.col("total")).alias("under18_share"),
        (pl.col("age65plus") / pl.col("total")).alias("age65plus_share"),
        pl.col("total").cast(pl.Float64).log().alias("log_total"),
        pl.col("median_hh_income").log().alias("log_median_hh_income"),
    )
    return out.sort("entity")


def combine(towns: list[str], table: pl.DataFrame, case_id: str) -> dict[str, Any]:
    """The case's one feature row. Several towns are summed, not averaged.

    Counts add. The shares are the summed numerators over the summed total, so a
    large town weighs more than a small one. Median income is the household-weighted
    mean of the towns' medians (see module docstring).
    """
    rows = {r["entity"]: r for r in table.filter(pl.col("entity").is_in(towns)).iter_rows(named=True)}
    missing = [t for t in towns if t not in rows]
    if missing:
        raise ValueError(
            f"no complete {FEATURE_YEAR} features for {', '.join(missing)} (population, age bands and median "
            f"income are all needed), so {case_id} cannot be matched"
        )
    parts = [rows[t] for t in towns]
    total = sum(p["total"] for p in parts)
    under18 = sum(p["under18"] for p in parts)
    age65 = sum(p["age65plus"] for p in parts)
    if len(parts) == 1:
        income = parts[0]["median_hh_income"]
        method = INCOME_SINGLE
    else:
        weights = [p["households"] for p in parts]
        if any(w is None or w <= 0 for w in weights):
            raise ValueError(f"{case_id}: a town has no household count, so the income cannot be weighted")
        income = sum(p["median_hh_income"] * w for p, w in zip(parts, weights)) / sum(weights)
        method = INCOME_COMBINED
    return {
        "entity": case_id,
        "towns": list(towns),
        "county": parts[0]["county"],
        "total": total,
        "under18": under18,
        "age65plus": age65,
        "median_hh_income": income,
        "under18_share": under18 / total,
        "age65plus_share": age65 / total,
        "log_total": math.log(total),
        "log_median_hh_income": math.log(income),
        "income_method": method,
        "components": [
            {k: p[k] for k in ("entity", "total", "under18", "age65plus", "households", "median_hh_income")}
            for p in parts
        ],
    }


def fit_zscore(table: pl.DataFrame) -> dict[str, Any]:
    """Mean and population standard deviation (ddof 0) of each feature over every town."""
    mean = {f: float(table[f].mean()) for f in FEATURES}
    std = {f: float(table[f].std(ddof=0)) for f in FEATURES}
    for f, s in std.items():
        if not s > 0:
            raise ValueError(f"feature {f} has no spread across towns, so it cannot be z-scored")
    return {"n": table.height, "ddof": 0, "mean": mean, "std": std}


def with_z(table: pl.DataFrame, params: dict[str, Any]) -> pl.DataFrame:
    return table.with_columns(
        ((pl.col(f) - params["mean"][f]) / params["std"][f]).alias("z_" + f) for f in FEATURES
    )


# --- matching -------------------------------------------------------------------


def match(case: str, pool: pl.DataFrame, k: int = 5, k_min: int = 3) -> list[dict[str, Any]]:
    """The `k` towns nearest `case`.

    `pool` has one row per town with `entity`, the four ``z_*`` columns and the raw
    feature columns, and includes the case's own row (``entity == case``), which is
    never returned. Order is by distance, then by entity slug, whatever the row
    order of `pool`. Raises :class:`InsufficientComparisons` if fewer than `k_min`
    candidates are left.
    """
    rows = pool.to_dicts()
    me = [r for r in rows if r["entity"] == case]
    if len(me) != 1:
        raise ValueError(f"{case} must appear exactly once in the pool (found {len(me)})")
    anchor = me[0]
    scored = []
    for r in rows:
        if r["entity"] == case:
            continue
        dist = math.sqrt(sum((r[c] - anchor[c]) ** 2 for c in Z_COLUMNS))
        scored.append((round(dist, 9), r["entity"], dist, r))
    if len(scored) < k_min:
        raise InsufficientComparisons(
            f"{case}: {len(scored)} candidate town(s) in the pool, fewer than the {k_min} needed"
        )
    scored.sort(key=lambda s: (s[0], s[1]))
    return [
        {
            "entity": entity,
            "distance": round(dist, 6),
            "features": {f: r[f] for f in RAW_FEATURES},
            "z": {f: round(r["z_" + f], 6) for f in FEATURES},
            "school_evidence": None,
        }
        for _, entity, dist, r in scored[:k]
    ]


# --- the case window and school evidence ------------------------------------------


def case_window(case: dict[str, Any], latest_year: int) -> tuple[int, int]:
    """First and last school-year-end the comparison towns must have had a school.

    From the closure vote year to the year before the merger took effect (the last
    year the town ran alone), or to the latest year on file when there is no merger.
    School years are keyed by the year they end in, as AOE keys them.
    """
    start = int(case["closure_vote"]["year"])
    merger = case.get("merger")
    end = int(merger["effective_fy"]) - 1 if merger else latest_year
    return start, end


def apply_placements(schools: pl.DataFrame, placements: list[dict[str, Any]]) -> pl.DataFrame:
    """Fill the town of schools the geocoder file does not place, from documented placements.

    A school that already has a building town keeps it (the geocoder's answer is not
    overridden). A placement for a school the registry no longer lists adds a row.
    """
    out = schools
    known = set(out["ps_id"].to_list())
    for pl_ in placements:
        ps = pl_["ps_id"]
        if ps in known:
            out = out.with_columns(
                pl.when((pl.col("ps_id") == ps) & pl.col("municipality").is_null())
                .then(pl.lit(pl_["municipality"]))
                .otherwise(pl.col("municipality"))
                .alias("municipality"),
                pl.when((pl.col("ps_id") == ps) & pl.col("placement_basis").is_null())
                .then(pl.lit(pl_["basis"]))
                .otherwise(pl.col("placement_basis"))
                .alias("placement_basis"),
            )
        else:
            out = pl.concat(
                [out, pl.DataFrame([{"ps_id": ps, "school": None, "name": pl_.get("school_name_in_aoe_file"),
                                     "grade_span_class": None, "effective_to": None,
                                     "municipality": pl_["municipality"], "placement_basis": pl_["basis"]}],
                                   schema=out.schema)]
            )
    return out


def _norm_name(name: str) -> str:
    key = re.sub(r"\s+", " ", re.sub(r"[.,']", "", name.upper())).strip()
    key = re.sub(r"^SAINT ", "ST ", key)
    return re.sub(r"^MOUNT ", "MT ", key)


def _town_by_name(names: dict[str, str]):
    """A function from a school's name to the town whose name it starts with (longest match), or None."""
    by_name = sorted(((_norm_name(n), slug) for n, slug in names.items()), key=lambda t: -len(t[0]))

    def find(school_name: str) -> str | None:
        s = _norm_name(school_name)
        for key, slug in by_name:
            if s == key or s.startswith(key + " "):
                return slug
        return None

    return find


def school_status(
    enr: pl.DataFrame, schools: pl.DataFrame, names: dict[str, str], years: list[int]
) -> dict[str, dict[int, str]]:
    """For each town with any school, its status in each year that is in the enrollment file.

    ``confirmed``: a school whose building the geocoder file places in the town had
    elementary pupils that fall. ``possible``: only a school the geocoder file does
    not place, whose name starts with the town's name, did. ``none``: neither. A
    town with no school at all is absent from the result (read it as ``none`` every
    year). Years before the file starts are left out, not marked ``none``.
    """
    have = set(enr["year"].unique().to_list())
    use = [y for y in years if y in have]
    placed = {r["ps_id"]: r["municipality"] for r in schools.iter_rows(named=True) if r["municipality"]}
    town_by_name = _town_by_name(names)

    confirmed: dict[str, set[int]] = {}
    possible: dict[str, set[int]] = {}
    for r in enr.filter(pl.col("elementary") > 0).iter_rows(named=True):
        if r["year"] not in use:
            continue
        if r["ps_id"] in placed:
            confirmed.setdefault(placed[r["ps_id"]], set()).add(r["year"])
        else:
            slug = town_by_name(r["name"])
            if slug:
                possible.setdefault(slug, set()).add(r["year"])
    out: dict[str, dict[int, str]] = {}
    for slug in sorted(set(confirmed) | set(possible)):
        out[slug] = {
            y: "confirmed" if y in confirmed.get(slug, ()) else "possible" if y in possible.get(slug, ()) else "none"
            for y in use
        }
    return out


def _span(years: list[int]) -> str:
    """[2013, 2014, 2015, 2017] -> '2013-2015, 2017'."""
    out, start, prev = [], None, None
    for y in sorted(years):
        if start is None:
            start = prev = y
        elif y == prev + 1:
            prev = y
        else:
            out.append(f"{start}-{prev}" if prev != start else str(start))
            start = prev = y
    if start is not None:
        out.append(f"{start}-{prev}" if prev != start else str(start))
    return ", ".join(out)


def _placement_fields(ps_id: str, basis: str, placements: dict[str, dict[str, Any]]) -> dict[str, Any]:
    """What a hand-curated placement adds to a school's entry in `school_evidence`."""
    p = placements.get(ps_id, {})
    if basis == "town_plan":
        return {"documents": p["documents"]}
    if basis == "user_statement":
        return {
            "source": p["source"],
            "verified": p["verified"],
            **({"shared_with": p["shared_with"]} if p.get("shared_with") else {}),
            "note": p["note"],
            **({"documents": p["documents"]} if p.get("documents") else {}),
        }
    return {}


def _evidence(
    entity: str,
    window: tuple[int, int],
    status: dict[str, dict[int, str]],
    enr: pl.DataFrame,
    schools: pl.DataFrame,
    names: dict[str, str],
    first_year_on_file: int,
    placements: dict[str, dict[str, Any]],
) -> tuple[dict[str, Any] | None, str | None]:
    """The school_evidence object for a town, or (None, why not)."""
    wanted = list(range(window[0], window[1] + 1))
    before_file = [y for y in wanted if y < first_year_on_file]
    per_year = status.get(entity, {})
    if before_file:
        return None, (
            f"The case window starts in {window[0]}, before the AOE enrollment file does "
            f"({first_year_on_file}); years {_span(before_file)} have no school record on file."
        )
    if any(s != "confirmed" for s in per_year.values()):
        placed = set(schools.filter(pl.col("municipality").is_not_null())["ps_id"].to_list())
        find = _town_by_name(names)
        unconfirmed = [y for y in wanted if per_year.get(y) != "confirmed"]
        by_name = sorted(
            {
                r["name"]
                for r in enr.filter(pl.col("year").is_in(unconfirmed) & (pl.col("elementary") > 0)).iter_rows(named=True)
                if r["ps_id"] not in placed and find(r["name"]) == entity
            }
        )
        return None, (
            f"In {_span(unconfirmed)} the only school tied to {entity} is one that no building location or town plan "
            f"places in the town, so it is matched by name only ({'; '.join(by_name)}). Not counted as evidence."
        )
    mine = schools.filter(pl.col("municipality") == entity)
    ids = mine["ps_id"].to_list()
    rows = enr.filter(pl.col("ps_id").is_in(ids) & pl.col("year").is_in(wanted) & (pl.col("elementary") > 0))
    k6 = {y: int(v) for y, v in rows.group_by("year").agg(pl.col("elementary").sum()).sort("year").iter_rows()}
    used = set(rows["ps_id"].to_list())
    latest_name = {
        r["ps_id"]: r["name"] for r in enr.filter(pl.col("ps_id").is_in(list(used))).sort("year").iter_rows(named=True)
    }
    return (
        {
            "kind": "aoe_enrollment_by_school",
            "window": {"first_year": window[0], "last_year": window[1]},
            "schools": [
                {
                    "ps_id": r["ps_id"],
                    "school": r["school"],
                    "name_as_published": latest_name[r["ps_id"]],
                    "building_municipality": entity,
                    "placement_basis": r["placement_basis"],
                    **_placement_fields(r["ps_id"], r["placement_basis"], placements),
                }
                for r in mine.sort("ps_id").iter_rows(named=True)
                if r["ps_id"] in used
            ],
            "elementary_enrollment": k6,
        },
        None,
    )


# --- the document -----------------------------------------------------------------


def _r(x: float | None, nd: int = 6) -> float | None:
    return None if x is None else round(float(x), nd)


def _feature_out(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "total": int(row["total"]),
        "under18_share": _r(row["under18_share"]),
        "age65plus_share": _r(row["age65plus_share"]),
        "median_hh_income": _r(row["median_hh_income"], 2),
    }


def build_document(
    root: Path | None = None, k: int = 5, reserves: int = 5, k_min: int = 3, placements_file: Path | None = None,
    decisions_file: Path | None = None,
) -> tuple[dict[str, Any], list[Path]]:
    """Run the matching for every case. Returns the document and the input files it read."""
    base = Path(root) if root is not None else load.repo_root()
    dec = load.decennial(base)
    table = town_table(dec)
    params = fit_zscore(table)
    table_z = with_z(table, params)

    cases = load.closure_cases(base)
    recent = load.recent_closures(base)
    recent_towns = set(recent["entity"].to_list())
    case_of_town = {
        t: c["label"] + (", dropped from the study" if c.get("status") == "rejected" else "")
        for c in cases
        for t in c["towns"]
    }

    enr = load.enrollment(base)
    placements_path = Path(placements_file) if placements_file is not None else load.PLACEMENTS_FILE
    placements = load.school_placements(placements_path)
    placements_by_ps = {p_["ps_id"]: p_ for p_ in placements}
    decisions_path = Path(decisions_file) if decisions_file is not None else decisions_mod.DECISIONS_FILE
    decisions = decisions_mod.load_decisions(decisions_path)
    live_cases = {c["case_id"] for c in cases if c.get("status") != "rejected"}
    for d in decisions:
        if d["case"] not in live_cases:
            raise decisions_mod.DecisionError(
                f"decision for {d['case']}: no such case in registry/school-closures.yaml, or the case is rejected"
            )
    schools = apply_placements(load.schools(base), placements)
    registry_names = {
        r["name"]: r["slug"]
        for r in json.loads((base / "registry/entities/town.json").read_text(encoding="utf-8"))["records"]
    }
    first_year_on_file, latest_year = int(enr["year"].min()), int(enr["year"].max())

    # geography of towns that have no complete features (still reported when excluded)
    geo = {r["entity"]: county_of(r["geoid"]) for r in dec.filter(pl.col("year") == FEATURE_YEAR).iter_rows(named=True)}
    t2020 = {r["entity"]: r["total"] for r in dec.filter(pl.col("year") == 2020).iter_rows(named=True)}
    t2000 = {r["entity"]: r["total"] for r in dec.filter(pl.col("year") == FEATURE_YEAR).iter_rows(named=True)}

    out_cases = []
    for case in cases:
        if case.get("status") == "rejected":
            continue  # dropped from the study: no case in the output (its towns are still pool exclusions)
        cid, towns = case["case_id"], case["towns"]
        row = combine(towns, table, cid)
        counties = sorted({geo[t] for t in towns if geo.get(t)})
        zone = zone_counties(counties)
        window = case_window(case, latest_year)
        status = school_status(enr, schools, registry_names, list(range(window[0], window[1] + 1)))
        wanted_on_file = [y for y in range(window[0], window[1] + 1) if first_year_on_file <= y <= latest_year]

        exclusions: list[dict[str, str]] = []
        candidates = []
        for entity in sorted(geo):
            if entity in towns or geo[entity] not in zone:
                continue
            if entity in case_of_town:
                exclusions.append({"entity": entity, "reason": f"closure case ({case_of_town[entity]})"})
            elif entity in recent_towns:
                exclusions.append({"entity": entity, "reason": "recent closure (2019 or later, listed on the overview only)"})
            elif entity not in set(table["entity"].to_list()):
                exclusions.append({"entity": entity, "reason": f"no complete {FEATURE_YEAR} census features (population, age bands, median income)"})
            else:
                none_years = [y for y in wanted_on_file if status.get(entity, {}).get(y, "none") == "none"]
                if none_years:
                    exclusions.append(
                        {
                            "entity": entity,
                            "reason": f"no elementary enrollment found in the town in {_span(none_years)} (AOE October 1 count, kindergarten to grade 6: no school placed in the town or named for it had pupils)",
                        }
                    )
                else:
                    candidates.append(entity)

        case_z = with_z(pl.DataFrame([{k_: row[k_] for k_ in ("entity", *FEATURES, *RAW_FEATURES)}]), params)
        pool = pl.concat(
            [case_z.select("entity", *Z_COLUMNS, *RAW_FEATURES), table_z.filter(pl.col("entity").is_in(candidates)).select("entity", *Z_COLUMNS, *RAW_FEATURES)],
            how="vertical_relaxed",
        )
        full = match(cid, pool, k=max(len(candidates), 1), k_min=k_min)
        for i, c in enumerate(full, start=1):
            c["rank"] = i  # place by distance in the whole pool; a user override keeps its own rank
        picked, held, taken_out = decisions_mod.select(full, decisions, cid, k, reserves)
        if len(picked) < k_min:
            raise InsufficientComparisons(
                f"{cid}: {len(picked)} comparison town(s) left after the user's removals, fewer than the {k_min} needed"
            )

        ordered = []
        for c in picked + held:
            c["features"] = _feature_out(c["features"])
            ev, why = _evidence(c["entity"], window, status, enr, schools, registry_names, first_year_on_file, placements_by_ps)
            c["school_evidence"] = ev
            c["school_evidence_note"] = why
            ordered.append(
                {
                    kk: c[kk]
                    for kk in (
                        "rank", "entity", "distance", "features", "z", "selection", "replaces", "displaced_by",
                        "reason", "decided_by", "decided_on", "school_evidence", "school_evidence_note",
                    )
                    if kk in c
                }
            )
        n_picked = len(picked)

        case_total_2000 = int(row["total"])
        case_2020 = [t2020.get(t) for t in towns]
        case_total_2020 = None if any(v is None for v in case_2020) else int(sum(case_2020))
        def pool_check(e: str) -> dict[str, Any]:
            r2000 = t2000[e] / case_total_2000
            r2020 = None if case_total_2020 is None or t2020.get(e) is None else t2020[e] / case_total_2020
            ok2000 = 1 / FACTOR <= r2000 <= FACTOR
            ok2020 = None if r2020 is None else 1 / FACTOR <= r2020 <= FACTOR
            return {
                "total_2000": int(t2000[e]),
                "ratio_2000": _r(r2000),
                "within_factor_3_2000": ok2000,
                "total_2020": None if t2020.get(e) is None else int(t2020[e]),
                "ratio_2020": _r(r2020),
                "within_factor_3_2020": ok2020,
            }

        def has_warning(chk: dict[str, Any]) -> bool:
            return not chk["within_factor_3_2000"] or chk["within_factor_3_2020"] is False

        checks, warnings = [], []
        for group, items in (("comparison", ordered[:n_picked]), ("reserve", ordered[n_picked:])):
            for c in items:
                chk = pool_check(c["entity"])
                checks.append({"entity": c["entity"], "group": group, **chk})
                if has_warning(chk):
                    warnings.append(c["entity"])
        # A removed town is in no list, so it is not a warning in `warnings`; its own record says what the check found.
        removed_out = [{**r, "pool_check": {"warning": has_warning(chk := pool_check(r["entity"])), **chk}} for r in taken_out]

        out_cases.append(
            {
                "case_id": cid,
                "label": case["label"],
                "towns": towns,
                "status": case.get("status"),
                **({"approved_by": case["approved_by"], "approved_on": str(case["approved_on"])} if case.get("approved_by") else {}),
                "window": {"first_year": window[0], "last_year": window[1]},
                "counties": counties,
                "pool_counties": sorted(zone),
                "features": {**_feature_out(row), "z": {f: _r(case_z[f"z_{f}"][0]) for f in FEATURES}},
                "income_method": row["income_method"],
                "components": [
                    {"entity": p["entity"], "total": int(p["total"]), "under18": int(p["under18"]), "age65plus": int(p["age65plus"]),
                     "households": None if p["households"] is None else int(p["households"]),
                     "median_hh_income": _r(p["median_hh_income"], 2)}
                    for p in row["components"]
                ],
                "pool_size": len(candidates),
                "pool_exclusions": exclusions,
                "comparisons": ordered[:n_picked],
                "reserves": ordered[n_picked:],
                "removed": removed_out,
                "pool_checks": {
                    "factor": FACTOR,
                    "case": {"total_2000": case_total_2000, "total_2020": case_total_2020},
                    "towns": checks,
                    "warnings": sorted(set(warnings)),
                },
            }
        )

    adj_path = ADJACENCY_FILE
    enr_path = load.enrollment_path(base)
    doc = {
        "schema_version": "1.0",
        "method": {
            "algorithm": ALGORITHM,
            "algorithm_version": ALGORITHM_VERSION,
            "feature_year": FEATURE_YEAR,
            "features": list(FEATURES),
            "feature_notes": {
                "log_total": "natural log of the 2000 decennial population (SF1)",
                "under18_share": "(under 5 + 5 to 17) / total population, 2000 SF1",
                "age65plus_share": "65 and over / total population, 2000 SF1",
                "log_median_hh_income": "natural log of 1999 median household income, 2000 SF3",
            },
            "standardization": {
                "population": f"every Vermont town with all four features in the {FEATURE_YEAR} census, closure towns included",
                **params,
            },
            "distance": "Euclidean distance between z-score vectors, equal weights",
            "comparisons_per_case": k,
            "reserves_per_case": reserves,
            "k_min": k_min,
            "tie_break": "entity slug, ascending",
            "pool_rule": "towns in the case's county or a county that borders it",
            "pool_exclusions": [
                "every town in a closure case in registry/school-closures.yaml (any status, joined towns included)",
                "every town in recent_closures",
                "a town with no complete 2000 features",
                "a town with no elementary enrollment (kindergarten to grade 6) in some school year of the case window, "
                "from the AOE October 1 count",
            ],
            "window_rule": "closure vote year to the year before the merger took effect, or to the latest year on file "
            "when there is no merger; school years are keyed by the year they end in",
            "school_evidence": {
                "kind": "aoe_enrollment_by_school",
                "file": _ref(enr_path, base),
                "sha256": provenance.sha256_file(enr_path),
                "collection": load.FALL_COLLECTION,
                "definition": "kindergarten (full and part time) plus grades 1 to 6 headcount of the school(s) placed in the town, "
                "every school year of the window. A school is placed by derived/school-municipality (a point in a "
                "town boundary) or by a town plan listed in analysis/economics/src/econ/data/school-placements.yaml. A school "
                "with neither is matched to a town by name only, which is not evidence: the town stays in the pool and "
                "school_evidence is null.",
            },
            "decisions": {
                "file": _data_ref(decisions_path),
                "sha256": provenance.sha256_file(decisions_path),
                "applied": len(decisions),
                "rule": "a user override brings one pool town in as a comparison and moves the town it replaces to the "
                "reserves; the swapped-in town keeps its own distance rank and still gets its pool check. A user removal "
                "then takes one comparison out: no town takes its place, it is not a reserve, and it is listed in the "
                "case's `removed` with its reason and the pool check it had. At least k_min comparisons must stay",
            },
            "pool_check_factor": FACTOR,
            "county_adjacency": {"file": "analysis/economics/src/econ/data/vt-county-adjacency.yaml"},
        },
        "cases": out_cases,
    }
    inputs = input_files(base, placements_path, decisions_path)
    return doc, inputs


def input_files(base: Path, placements_file: Path | None = None, decisions_file: Path | None = None) -> list[Path]:
    """Every file a match run reads. `econ series` pins these too: its provenance record covers both outputs."""
    return [
        base / "warehouse/census/decennial-town.yaml",
        base / "registry/school-closures.yaml",
        base / "registry/entities/town.json",
        base / "registry/entities/school.json",
        base / "derived/school-municipality/vt-school-municipality.yaml",
        load.enrollment_path(base),
        ADJACENCY_FILE,
        Path(placements_file) if placements_file is not None else load.PLACEMENTS_FILE,
        Path(decisions_file) if decisions_file is not None else decisions_mod.DECISIONS_FILE,
    ]


def _data_ref(path: Path) -> str:
    """Repo path of a file in this package's data directory; any other file (a test's) is named by its file name."""
    if path.resolve().parent == (Path(__file__).parent / "data").resolve():
        return f"analysis/economics/src/econ/data/{path.name}"
    return path.name


def _ref(path: Path, base: Path) -> str:
    return path.resolve().relative_to(base.resolve()).as_posix()


HEADER = """\
# Proposed comparison towns for each closure case (derived; do not hand-edit).
#
# Written by `uv run econ match` (analysis/economics/src/econ/match.py) from the 2000 decennial
# census, registry/school-closures.yaml, the AOE enrollment file and the user's decisions (overrides
# and removals) in analysis/economics/src/econ/data/town-decisions.yaml. Inputs and output are pinned
# in provenance.yaml beside this file. The method is in `method` below; `pool_checks` shows which
# towns are more than three times bigger or smaller than the case, user overrides included. `removed`
# lists the towns the user took out of a case's comparisons; they are not replaced.
"""


def dumps(doc: dict[str, Any]) -> str:
    return HEADER + yaml.safe_dump(doc, sort_keys=False, allow_unicode=True, width=110, default_flow_style=False)


def run(root: Path | None = None, out_dir: Path | None = None, check: bool = False,
        k: int = 5, reserves: int = 5, k_min: int = 3, placements_file: Path | None = None,
        decisions_file: Path | None = None) -> int:
    """Write derived/economics/comparisons.yaml and provenance.yaml; with `check`, only compare."""
    base = Path(root) if root is not None else load.repo_root()
    out = Path(out_dir) if out_dir is not None else base / "derived" / "economics"
    doc, inputs = build_document(base, k=k, reserves=reserves, k_min=k_min, placements_file=placements_file,
                                 decisions_file=decisions_file)
    text = dumps(doc)
    target = out / "comparisons.yaml"
    if check:
        same = target.exists() and target.read_text(encoding="utf-8") == text
        return 0 if same else 1
    out.mkdir(parents=True, exist_ok=True)
    target.write_text(text, encoding="utf-8")
    provenance.write(
        out,
        inputs,
        ALGORITHM,
        ALGORITHM_VERSION,
        [target],
        command="match",
        parameters={"k": k, "reserves": reserves, "k_min": k_min, "feature_year": FEATURE_YEAR, "pool_check_factor": FACTOR},
        root=base,
    )
    return 0
