"""Loaders: warehouse/ and registry/ YAML -> long-format polars DataFrames.

Every loader returns one row per entity and year (ACS: per entity, vintage and
measure) with an `entity` column (a registry slug such as ``town/plymouth``) and
a `year` column. A figure the source does not give is null, never 0, and the
reason travels in a ``*_reason`` / ``gap_reason`` column where the warehouse
records one. Nothing is filled, interpolated or defaulted here: the loaders only
reshape what the importers already wrote.

Each loader takes an optional ``root`` (the repo root) so tests can point it at
a small fixture tree laid out like the real repo.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

import polars as pl
import yaml


def repo_root() -> Path:
    """The repository root: ``$ECON_REPO_ROOT`` if set, else four levels above this file."""
    env = os.environ.get("ECON_REPO_ROOT")
    if env:
        return Path(env)
    # analysis/economics/src/econ/load.py -> repo root is parents[4]
    return Path(__file__).resolve().parents[4]


_YAML_LOADER = getattr(yaml, "CSafeLoader", yaml.SafeLoader)  # the C loader is ~10x faster on the big warehouse files


def _read_yaml(path: Path) -> Any:
    with path.open("r", encoding="utf-8") as fh:
        return yaml.load(fh, Loader=_YAML_LOADER)  # noqa: S506  (a safe loader)


def _root(root: Path | None) -> Path:
    return Path(root) if root is not None else repo_root()


def _rows_frame(rows: list[dict[str, Any]], schema: dict[str, Any]) -> pl.DataFrame:
    if not rows:
        return pl.DataFrame(schema=schema)
    return pl.DataFrame(rows, schema=schema)


# --- decennial ----------------------------------------------------------------

_DECENNIAL_SCHEMA = {
    "entity": pl.Utf8,
    "year": pl.Int64,
    "geoid": pl.Utf8,
    "total": pl.Int64,
    "under5": pl.Int64,
    "a5_17": pl.Int64,
    "a18_34": pl.Int64,
    "a35_64": pl.Int64,
    "a65plus": pl.Int64,
    "housing_units": pl.Int64,
    "seasonal_vacant": pl.Int64,
    "median_hh_income": pl.Int64,
    "below_poverty": pl.Int64,
    "poverty_universe": pl.Int64,
}


def decennial(root: Path | None = None) -> pl.DataFrame:
    """Decennial census 2000/2010/2020 by town and year.

    Income and poverty (2000 SF3) are null for 2010 and 2020. `geoid` is the one
    that census used (three towns were respelled, and their GEOIDs changed).
    """
    doc = _read_yaml(_root(root) / "warehouse" / "census" / "decennial-town.yaml")
    rows: list[dict[str, Any]] = []
    for town in doc["towns"]:
        by_year = town.get("geoid_by_year") or {}
        for year, v in sorted(town["years"].items(), key=lambda kv: int(kv[0])):
            age = v.get("age") or {}
            rows.append(
                {
                    "entity": town["entity"],
                    "year": int(year),
                    "geoid": by_year.get(str(year)) or by_year.get(year) or town.get("geoid"),
                    "total": v.get("total"),
                    "under5": age.get("under5"),
                    "a5_17": age.get("a5_17"),
                    "a18_34": age.get("a18_34"),
                    "a35_64": age.get("a35_64"),
                    "a65plus": age.get("a65plus"),
                    "housing_units": v.get("housing_units"),
                    "seasonal_vacant": v.get("seasonal_vacant"),
                    "median_hh_income": v.get("median_hh_income"),
                    "below_poverty": v.get("below_poverty"),
                    "poverty_universe": v.get("poverty_universe"),
                }
            )
    return _rows_frame(rows, _DECENNIAL_SCHEMA)


# --- ACS ----------------------------------------------------------------------

_ACS_SCHEMA = {
    "entity": pl.Utf8,
    "year": pl.Int64,
    "period_start": pl.Int64,
    "measure": pl.Utf8,
    "estimate": pl.Float64,
    "moe": pl.Float64,
    "blank_reason": pl.Utf8,
}


def acs(root: Path | None = None) -> pl.DataFrame:
    """ACS 5-year estimates, one row per town, vintage and measure.

    `year` is the vintage (the last year of the 5-year period) and `period_start`
    its first year. A suppressed or not-computed cell has `estimate` null and its
    `blank_reason`; a real estimate whose margin Census did not give keeps the
    estimate and has `moe` null.
    """
    doc = _read_yaml(_root(root) / "warehouse" / "census" / "acs5-town.yaml")
    rows: list[dict[str, Any]] = []
    for town in doc["towns"]:
        for vintage, measures in sorted(town["vintages"].items(), key=lambda kv: int(kv[0])):
            for measure, cell in measures.items():
                rows.append(
                    {
                        "entity": town["entity"],
                        "year": int(vintage),
                        "period_start": int(vintage) - 4,
                        "measure": measure,
                        "estimate": cell.get("estimate"),
                        "moe": cell.get("moe"),
                        "blank_reason": cell.get("blank_reason"),
                    }
                )
    return _rows_frame(rows, _ACS_SCHEMA)


# --- PEP ----------------------------------------------------------------------

_PEP_SCHEMA = {"entity": pl.Utf8, "year": pl.Int64, "population": pl.Int64, "source_file": pl.Utf8}


def pep(root: Path | None = None) -> pl.DataFrame:
    """Yearly population estimates (modelled, not counts), with the file each year came from."""
    doc = _read_yaml(_root(root) / "warehouse" / "census" / "pep-town-yearly.yaml")
    sources = {str(k): v for k, v in (doc.get("year_sources") or {}).items()}
    rows = [
        {
            "entity": town["entity"],
            "year": int(year),
            "population": value,
            "source_file": sources.get(str(year)),
        }
        for town in doc["towns"]
        for year, value in sorted(town["years"].items(), key=lambda kv: int(kv[0]))
    ]
    return _rows_frame(rows, _PEP_SCHEMA)


# --- tax ----------------------------------------------------------------------

_TAX_SCHEMA = {
    "entity": pl.Utf8,
    "year": pl.Int64,
    "source": pl.Utf8,
    "homestead_rate": pl.Float64,
    "nonresidential_rate": pl.Float64,
    "cla": pl.Float64,
    "equalized_grand_list": pl.Float64,
    "effective_homestead_rate": pl.Float64,
    "effective_nonresidential_rate": pl.Float64,
    "active_tif": pl.Boolean,
    "spending_per_equalized_pupil": pl.Float64,
    "statewide_base_rate": pl.Float64,
    "statewide_base_nonres_rate": pl.Float64,
    "read_by_eye": pl.Boolean,
    "gap_reason": pl.Utf8,
    "spending_gap_reason": pl.Utf8,
}

# Report spellings the registry spells differently. Keys and values are upper case.
# Mirrors ALIASES in tools/src/tax-rates/history-parse.ts, which placed the history years.
_TOWN_ALIASES = {
    "ENOSBURG": "ENOSBURGH",
    "FERRISBURG": "FERRISBURGH",
    "ALBURG": "ALBURGH",
    "ISLE LA MOTTE": "ISLE LAMOTTE",
    "ESSEX": "ESSEX TOWN",
    "ESSEX JCT": "ESSEX JUNCTION",
    "UNDERHILL": "UNDERHILL TOWN",
    # AOE records residency for these three through the incorporated school district.
    "BENNINGTON": "BENNINGTON ID",
    "BRADFORD": "BRADFORD ID",
    "BARTON": "BARTON ID",
    "WARREN'S GORE": "WARRENS GRANT",
    "WARRENS GORE": "WARRENS GRANT",
    "AVERY'S GORE": "AVERYS GORE",
    "WARNER'S GRANT": "WARNERS GRANT",
}


def _registry_names(root: Path) -> dict[str, str]:
    """Upper-case registry town name -> slug."""
    doc = json.loads((root / "registry" / "entities" / "town.json").read_text(encoding="utf-8"))
    return {r["name"].upper(): r["slug"] for r in doc["records"]}


def town_entity(name: str, names: dict[str, str]) -> str | None:
    """Map a town name as the Tax Department prints it to a registry slug, or None."""
    key = re.sub(r"\s+", " ", name.upper().replace(".", "")).strip()
    key = re.sub(r"^SAINT ", "ST ", key)
    key = re.sub(r"^MOUNT ", "MT ", key)
    key = _TOWN_ALIASES.get(key, key)
    return names.get(key) or names.get(key.replace("'", ""))


def _tax_history_rows(root: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for path in sorted((root / "warehouse" / "tax-rates-history").glob("fy*.yaml")):
        doc = _read_yaml(path)
        year = int(doc["fiscal_year"])
        base_nonres = (doc.get("statewide_base") or {}).get("nonresidential_rate")
        year_rates_gap: str | None = None
        year_spend_gap: str | None = None
        towns_rates_gap: dict[str, str] = {}
        towns_spend_gap: dict[str, str] = {}
        for np_ in doc.get("not_published") or []:
            field, scope, reason = np_.get("field"), np_.get("scope"), np_.get("reason")
            for_towns = np_.get("entities") or []
            if field == "tax_rates":
                if scope == "towns":
                    towns_rates_gap.update({e: reason for e in for_towns})
                else:
                    year_rates_gap = reason
            elif field == "spending_per_equalized_pupil":
                if scope == "towns":
                    towns_spend_gap.update({e: reason for e in for_towns})
                else:
                    year_spend_gap = reason

        seen: set[str] = set()
        for t in doc.get("towns") or []:
            e = t["entity"]
            seen.add(e)
            spend = t.get("spending_per_equalized_pupil")
            rows.append(
                {
                    "entity": e,
                    "year": year,
                    "source": "tax-rates-history",
                    "homestead_rate": t.get("homestead_rate"),
                    "nonresidential_rate": t.get("nonresidential_rate"),
                    "cla": t.get("cla"),
                    "equalized_grand_list": t.get("equalized_grand_list"),
                    "effective_homestead_rate": t.get("effective_homestead_rate"),
                    "effective_nonresidential_rate": t.get("effective_nonresidential_rate"),
                    "active_tif": t.get("active_tif"),
                    "spending_per_equalized_pupil": spend,
                    "statewide_base_rate": t.get("statewide_base_rate"),
                    "statewide_base_nonres_rate": base_nonres,
                    "read_by_eye": bool(t.get("read_by_eye", False)),
                    "gap_reason": None,
                    "spending_gap_reason": (
                        None if spend is not None else towns_spend_gap.get(e) or year_spend_gap
                    ),
                }
            )
        # Towns with spending but no Tax Department row, and towns the report lists as
        # gaps: a row with null rates and the reason, so the gap is visible, never a 0.
        for s in doc.get("spending_without_tax_data") or []:
            if s["entity"] in seen:
                continue
            seen.add(s["entity"])
            rows.append(
                {
                    "entity": s["entity"],
                    "year": year,
                    "source": "tax-rates-history",
                    "homestead_rate": None,
                    "nonresidential_rate": None,
                    "cla": None,
                    "equalized_grand_list": None,
                    "effective_homestead_rate": None,
                    "effective_nonresidential_rate": None,
                    "active_tif": None,
                    "spending_per_equalized_pupil": s.get("spending_per_equalized_pupil"),
                    "statewide_base_rate": None,
                    "statewide_base_nonres_rate": None,
                    "read_by_eye": False,
                    "gap_reason": towns_rates_gap.get(s["entity"]) or year_rates_gap or "no Tax Department row",
                    "spending_gap_reason": None,
                }
            )
        for e, reason in towns_rates_gap.items():
            if e in seen:
                continue
            rows.append(
                {
                    "entity": e,
                    "year": year,
                    "source": "tax-rates-history",
                    **{k: None for k in _TAX_SCHEMA if k not in ("entity", "year", "source", "read_by_eye")},
                    "read_by_eye": False,
                    "gap_reason": reason,
                }
            )
    return rows


def _tax_current_rows(root: Path, names: dict[str, str]) -> tuple[list[dict[str, Any]], list[str]]:
    rows: list[dict[str, Any]] = []
    unplaced: list[str] = []
    for path in sorted((root / "warehouse" / "tax-rates").glob("fy*.yaml")):
        doc = _read_yaml(path)
        year = int(doc["fiscal_year"])
        for t in doc["towns"]:
            entity = town_entity(t["town"], names)
            if entity is None:
                if t["town"] not in unplaced:
                    unplaced.append(t["town"])
                continue
            rows.append(
                {
                    "entity": entity,
                    "year": year,
                    "source": "tax-rates",
                    "homestead_rate": t.get("homestead_rate"),
                    "nonresidential_rate": t.get("nonhomestead_rate"),
                    "cla": t.get("cla"),
                    "equalized_grand_list": None,
                    "effective_homestead_rate": None,
                    "effective_nonresidential_rate": None,
                    "active_tif": None,
                    "spending_per_equalized_pupil": None,
                    "statewide_base_rate": None,
                    "statewide_base_nonres_rate": None,
                    "read_by_eye": False,
                    "gap_reason": None,
                    "spending_gap_reason": None,
                }
            )
    return rows, unplaced


def tax(root: Path | None = None) -> pl.DataFrame:
    """Town education tax figures by fiscal year, from both warehouse tax tables.

    `warehouse/tax-rates-history/` (FY2005-FY2020, annual reports) and
    `warehouse/tax-rates/` (FY2020+, rate workbooks). The `source` column says
    which. FY2020 is in both: the rates agree but the CLA does not (the annual
    report and the workbook print different values for every town), so both rows
    are kept and the caller picks with ``.filter(source == ...)``; nothing is
    averaged or deduplicated here. A year the Tax Department did not publish
    gives rows with null rates and a `gap_reason`; AOE spending is a separate
    column with its own `spending_gap_reason`. `read_by_eye` marks figures read
    from a page image. Names that match no registry town are listed by
    :func:`tax_unplaced`, not loaded.
    """
    r = _root(root)
    current, _ = _tax_current_rows(r, _registry_names(r))
    return _rows_frame(_tax_history_rows(r) + current, _TAX_SCHEMA).sort(["entity", "year", "source"])


def tax_unplaced(root: Path | None = None) -> list[str]:
    """Town names in warehouse/tax-rates/ that match no registry town (a gore, a school district)."""
    r = _root(root)
    return _tax_current_rows(r, _registry_names(r))[1]


# --- ZBP ----------------------------------------------------------------------

_ZBP_SCHEMA = {
    "entity": pl.Utf8,
    "year": pl.Int64,
    "establishments": pl.Int64,
    "size_1_4": pl.Int64,
    "size_5_9": pl.Int64,
    "size_10_19": pl.Int64,
    "size_20_plus": pl.Int64,
    "zips": pl.Utf8,
    "gap_reason": pl.Utf8,
}


def zbp(root: Path | None = None) -> pl.DataFrame:
    """ZIP Code Business Patterns establishments by town and year.

    A town-year with no registrations that the file covers is 0; a year with no
    usable ZIP row is null with `gap_reason`. `zips` is the ZIPs counted, comma-joined.
    """
    doc = _read_yaml(_root(root) / "warehouse" / "business" / "zbp-town.yaml")
    rows: list[dict[str, Any]] = []
    for town in doc["towns"]:
        for year, v in sorted(town["years"].items(), key=lambda kv: int(kv[0])):
            by = v.get("by_size") or {}
            rows.append(
                {
                    "entity": town["entity"],
                    "year": int(year),
                    "establishments": v.get("establishments"),
                    "size_1_4": by.get("1-4"),
                    "size_5_9": by.get("5-9"),
                    "size_10_19": by.get("10-19"),
                    "size_20_plus": by.get("20+"),
                    "zips": ",".join(v.get("zips") or []),
                    "gap_reason": v.get("gap_reason"),
                }
            )
    return _rows_frame(rows, _ZBP_SCHEMA)


# --- DOL QCEW -----------------------------------------------------------------

_DOL_SCHEMA = {
    "entity": pl.Utf8,
    "year": pl.Int64,
    "establishments": pl.Int64,
    "employment": pl.Int64,
    "total_wages": pl.Int64,
    "private_establishments": pl.Int64,
    "private_employment": pl.Int64,
    "private_total_wages": pl.Int64,
    "gap_reason": pl.Utf8,
}


def dol(root: Path | None = None) -> pl.DataFrame:
    """Vermont Department of Labor covered employment and wages (QCEW) by town and year.

    A town with no row in the workbooks has no rows here (a gap, not 0). A year
    where the Total Covered row is missing is null with `gap_reason`; the private
    figures, where the workbook has them, stay.
    """
    doc = _read_yaml(_root(root) / "warehouse" / "business" / "dol-qcew-town.yaml")
    rows: list[dict[str, Any]] = []
    for town in doc["towns"]:
        for year, v in sorted(town["years"].items(), key=lambda kv: int(kv[0])):
            priv = v.get("private") or {}
            gaps = v.get("gaps") or {}
            rows.append(
                {
                    "entity": town["entity"],
                    "year": int(year),
                    "establishments": v.get("establishments"),
                    "employment": v.get("employment"),
                    "total_wages": v.get("total_wages"),
                    "private_establishments": priv.get("establishments"),
                    "private_employment": priv.get("employment"),
                    "private_total_wages": priv.get("total_wages"),
                    "gap_reason": "; ".join(sorted(set(gaps.values()))) if gaps else None,
                }
            )
    return _rows_frame(rows, _DOL_SCHEMA)


# --- Secretary of State -------------------------------------------------------

_SOS_SCHEMA = {
    "entity": pl.Utf8,
    "year": pl.Int64,
    "group": pl.Utf8,
    "formed": pl.Int64,
    "ended": pl.Int64,
    "ended_administrative": pl.Int64,
}


def sos(root: Path | None = None) -> pl.DataFrame:
    """Secretary of State registrations formed and ended, by town, year and file group.

    `warehouse/business/sos-town.yaml` (npm run econ:business -- --sos) keeps each town's
    counts per `group` ("entity": LLCs, corporations, nonprofits and partnerships;
    "assumed_name": trade names), because the two are different kinds of registration
    and are never added together here. A year outside a group's coverage has no row (a
    gap); inside it a town with nothing is 0. A count the file gives for only one of
    `formed` / `ended` in a year (the two have different coverage) is null for the other.
    Returns an empty frame with the same columns while the file does not exist.
    """
    path = _root(root) / "warehouse" / "business" / "sos-town.yaml"
    if not path.exists():
        return pl.DataFrame(schema=_SOS_SCHEMA)
    doc = _read_yaml(path)
    rows: list[dict[str, Any]] = []
    for town in doc.get("towns") or []:
        groups = town.get("groups") or {}
        for group, body in sorted(groups.items()):
            for year, v in sorted((body.get("years") or {}).items(), key=lambda kv: int(kv[0])):
                rows.append(
                    {
                        "entity": town["entity"],
                        "year": int(year),
                        "group": group,
                        "formed": v.get("formed"),
                        "ended": v.get("ended"),
                        "ended_administrative": v.get("ended_administrative"),
                    }
                )
    return _rows_frame(rows, _SOS_SCHEMA)


# --- closure cases ------------------------------------------------------------

_CLOSURES_SCHEMA = {
    "case_id": pl.Utf8,
    "label": pl.Utf8,
    "entity": pl.Utf8,
    "is_primary": pl.Boolean,
    "year": pl.Int64,
    "school": pl.Utf8,
    "status": pl.Utf8,
    "closure_vote_year": pl.Int64,
    "last_year_open": pl.Utf8,
    "last_year_open_end": pl.Int64,
    "merger_vote_year": pl.Int64,
    "merger_effective_fy": pl.Int64,
}

_RECENT_SCHEMA = {"entity": pl.Utf8, "year": pl.Int64, "school": pl.Utf8}


def label_from_slug(slug: str) -> str:
    """'town/granville' -> 'Granville'. Used only when the registry gives no `label`."""
    return slug.split("/", 1)[-1].replace("-", " ").title()


def closure_cases(root: Path | None = None) -> list[dict[str, Any]]:
    """The cases from registry/school-closures.yaml, each with `case_id`, `label`, `towns`.

    `towns` is the primary town followed by every `joined_with` town; `case_id`
    is the primary town slug. The rest of each registry record is passed through.
    """
    doc = _read_yaml(_root(root) / "registry" / "school-closures.yaml")
    out: list[dict[str, Any]] = []
    for case in doc.get("cases") or []:
        towns = [case["town"], *(case.get("joined_with") or [])]
        out.append(
            {
                **case,
                "case_id": case["town"],
                "label": case.get("label") or label_from_slug(case["town"]),
                "towns": towns,
            }
        )
    return out


def closures(root: Path | None = None) -> pl.DataFrame:
    """One row per town in each closure case (a joined case lists every town).

    `year` is the closure vote year. `last_year_open_end` is the year that school
    year ends in (2009-10 -> 2010), the key AOE enrollment uses.
    """
    rows: list[dict[str, Any]] = []
    for case in closure_cases(root):
        last = case.get("last_year_open")
        last = None if last is None else str(last)
        merger = case.get("merger") or {}
        vote_year = (case.get("closure_vote") or {}).get("year")
        for town in case["towns"]:
            rows.append(
                {
                    "case_id": case["case_id"],
                    "label": case["label"],
                    "entity": town,
                    "is_primary": town == case["case_id"],
                    "year": vote_year,
                    "school": case.get("school"),
                    "status": case.get("status"),
                    "closure_vote_year": vote_year,
                    "last_year_open": last,
                    "last_year_open_end": int(last[:4]) + 1 if last else None,
                    "merger_vote_year": (merger.get("vote") or {}).get("year"),
                    "merger_effective_fy": merger.get("effective_fy"),
                }
            )
    return _rows_frame(rows, _CLOSURES_SCHEMA)


def recent_closures(root: Path | None = None) -> pl.DataFrame:
    """Closures from 2019 on, listed on the overview only (never cases)."""
    doc = _read_yaml(_root(root) / "registry" / "school-closures.yaml")
    rows = [
        {"entity": r["town"], "year": r.get("year"), "school": r.get("school")}
        for r in doc.get("recent_closures") or []
    ]
    return _rows_frame(rows, _RECENT_SCHEMA)


# --- schools and enrollment (evidence that a town kept a school) ---------------

_ENROLLMENT_SCHEMA = {
    "year": pl.Int64,
    "ps_id": pl.Utf8,
    "name": pl.Utf8,
    "elementary": pl.Int64,
    "total": pl.Int64,
}
_ELEMENTARY_COLUMNS = (
    "Kindergarten Full Time",
    "Kindergarten Part Time",
    "First Grade",
    "Second Grade",
    "Third Grade",
    "Fourth Grade",
    "Fifth Grade",
    "Sixth Grade",
)
FALL_COLLECTION = "DC#06_FALL_ADM_Official"


def enrollment_path(root: Path | None = None) -> Path:
    """The AOE enrollment dashboard CSV under intake/aoe-enrollment/ (the one file there)."""
    found = sorted((_root(root) / "intake" / "aoe-enrollment").glob("*/Vermont-Education-Dashboard-Enrollment-*.csv"))
    if len(found) != 1:
        raise FileNotFoundError(f"expected one AOE enrollment CSV under intake/aoe-enrollment/, found {len(found)}")
    return found[0]


def enrollment(root: Path | None = None) -> pl.DataFrame:
    """AOE school enrollment, one row per school (`ps_id`) and school year.

    `year` is the year the school year ENDS (2009-10 is 2010), AOE's own key.
    Only the October 1 headcount (``DC#06_FALL_ADM_Official``) is used, as the
    small-sparse work does. `elementary` is kindergarten (full and part time)
    plus grades 1-6; a K-8 school counts, a 7-12 school has 0. The file repeats a
    few school-years, so repeats collapse to the largest figure.
    """
    import csv

    best: dict[tuple[int, str], dict[str, Any]] = {}
    with enrollment_path(root).open("r", encoding="utf-8-sig", newline="") as fh:
        for rec in csv.DictReader(fh):
            if rec.get("Data Collection Name") != FALL_COLLECTION:
                continue
            key = (int(rec["School Year"]), rec["School Identifier"])
            elem = sum(int(rec[c] or 0) for c in _ELEMENTARY_COLUMNS)
            row = {
                "year": key[0],
                "ps_id": key[1],
                "name": rec["Organization Name"],
                "elementary": elem,
                "total": int(rec["Total"] or 0),
            }
            if key not in best or elem > best[key]["elementary"]:
                best[key] = row
    return _rows_frame(sorted(best.values(), key=lambda r: (r["ps_id"], r["year"])), _ENROLLMENT_SCHEMA)


_SCHOOLS_SCHEMA = {
    "ps_id": pl.Utf8,
    "school": pl.Utf8,
    "name": pl.Utf8,
    "grade_span_class": pl.Utf8,
    "effective_to": pl.Utf8,
    "municipality": pl.Utf8,
    "placement_basis": pl.Utf8,
}


def schools(root: Path | None = None) -> pl.DataFrame:
    """Registry schools with the town each building stands in.

    The town comes from derived/school-municipality (a point-in-polygon on AOE's
    coordinates), never from a mailing city. A school that file does not place
    has a null `municipality`; nothing is inferred here.
    """
    r = _root(root)
    reg = json.loads((r / "registry" / "entities" / "school.json").read_text(encoding="utf-8"))["records"]
    placed = {
        s["school"]: s.get("municipality")
        for s in _read_yaml(r / "derived" / "school-municipality" / "vt-school-municipality.yaml")["schools"]
    }
    rows = [
        {
            "ps_id": s["aoe_org_id"],
            "school": s["slug"],
            "name": s["name"],
            "grade_span_class": s.get("grade_span_class"),
            "effective_to": s.get("effective_to"),
            "municipality": placed.get(s["slug"]),
            "placement_basis": "derived/school-municipality" if placed.get(s["slug"]) else None,
        }
        for s in reg
    ]
    return _rows_frame(rows, _SCHOOLS_SCHEMA)


PLACEMENTS_FILE = Path(__file__).parent / "data" / "school-placements.yaml"


def school_placements(path: Path | None = None) -> list[dict[str, Any]]:
    """Hand-curated placements of schools that derived/school-municipality does not locate.

    Each has `ps_id`, `municipality`, `basis` and the town-plan `documents` that say so.
    """
    doc = _read_yaml(Path(path) if path is not None else PLACEMENTS_FILE)
    placements = list(doc.get("placements") or [])
    for p in placements:
        _check_placement(p)
    return placements


def _check_placement(p: dict[str, Any]) -> None:
    """A town-plan placement carries documents; a user-statement one carries its source and says it is unverified."""
    where = f"school placement {p.get('ps_id')}"
    basis = p.get("basis")
    if basis == "town_plan":
        if not p.get("documents"):
            raise ValueError(f"{where}: basis town_plan needs the documents that place the school")
    elif basis == "user_statement":
        missing = [k for k in ("source", "verified", "note", "statement") if p.get(k) in (None, "")]
        if missing:
            raise ValueError(f"{where}: basis user_statement needs {', '.join(missing)}")
        if not isinstance(p["verified"], bool):
            raise ValueError(f"{where}: verified must be true or false")
        if p["verified"] and not p.get("documents"):
            raise ValueError(f"{where}: a user statement is only verified: true when documents back it")
    else:
        raise ValueError(f"{where}: basis must be town_plan or user_statement, got {basis!r}")


# --- series inputs that are not long frames ------------------------------------


def sos_coverage(root: Path | None = None) -> dict[str, Any]:
    """Which years each Secretary of State file group covers, and why, from the warehouse header.

    ``{group: {"formed": (first, last), "ended": (first, last), "basis": str}}``. Empty while
    the file does not exist. A year outside the range is a gap, not a zero.
    """
    path = _root(root) / "warehouse" / "business" / "sos-town.yaml"
    if not path.exists():
        return {}
    doc = _read_yaml(path)
    out: dict[str, Any] = {}
    for group, body in (doc.get("file_groups") or {}).items():
        cov = body.get("coverage") or {}
        out[group] = {
            kind: (int(cov[kind]["first_year"]), int(cov[kind]["last_year"]))
            for kind in ("formed", "ended")
            if cov.get(kind)
        }
        out[group]["basis"] = body.get("coverage_basis")
    return out


def dol_missing_years(root: Path | None = None) -> dict[str, list[int]]:
    """Years inside the DOL file's span for which a town has no row at all (a gap, never 0)."""
    doc = _read_yaml(_root(root) / "warehouse" / "business" / "dol-qcew-town.yaml")
    return {t["entity"]: [int(y) for y in (t.get("missing_years") or [])] for t in doc["towns"]}


def income_brackets(root: Path | None = None) -> dict[str, Any]:
    """Household income brackets by town and period (2000 SF3 P052, ACS B19001).

    ``{"bounds": [{lower, upper}, ...], "towns": {entity: {"decennial_2000": [counts] | None,
    "acs": {year: [counts]}}}}``. The 16 counts follow ``bounds``. ACS counts are the
    estimates only; a combined median needs no margin here.
    """
    doc = _read_yaml(_root(root) / "warehouse" / "census" / "income-brackets-town.yaml")
    towns: dict[str, Any] = {}
    for t in doc["towns"]:
        dec = t.get("decennial_2000")
        towns[t["entity"]] = {
            "decennial_2000": list(dec["brackets"]) if dec and dec.get("brackets") is not None else None,
            "acs": {
                int(y): [b["estimate"] if isinstance(b, dict) else b for b in v["brackets"]]
                for y, v in (t.get("acs") or {}).items()
            },
        }
    return {"bounds": doc["bracket_bounds"], "towns": towns}
