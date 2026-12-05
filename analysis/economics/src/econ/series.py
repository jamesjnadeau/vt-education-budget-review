"""Per-case series and plain-language readings (`uv run econ series`, plan Task 12).

For each case the user approved in ``derived/economics/comparisons.yaml`` (Plymouth, Morgan,
Granville-Hancock) this builds, for each measure, a yearly line for the case and for each
comparison town, the comparison-town median, the case's change against the comparison median
change, and one plain-language reading from the three templates in :mod:`econ.readings`.
Output: ``derived/economics/series.yaml`` plus ``provenance.yaml``. Method in
``docs/economics/series-method.md``; the rules are summarised here.

Gaps. A year outside a source's coverage, or one the source does not give, is ``value: null``
with a ``gap_reason``; it is never filled, interpolated or zero. A year the source covers in
which nothing happened is 0 (Secretary of State formed and ended).

A case of several towns (Granville-Hancock) is one combined line: counts are summed, shares
are recomputed from the summed counts, ACS margins are the root of the summed squares (null if
any input margin is null), the median household income is interpolated from the summed income
brackets of one period (``method: bracket_interpolation``, ``rough``), and the tax index is
the average of the towns' indexes weighted by equalized grand list. The Gini index and the
spending per pupil cannot be combined; each town has its own line under ``parts`` and there is
no combined line.

Before and after. For each measure the "before" year is the latest year in which the case and
at least three comparison towns have a value and whose figure was taken on or before the last
day of the final school year (30 June of the year that school year ends in). The "after" year
is the latest such year inside the town-alone window: taken before the union district started
(1 July of the year before its first fiscal year; with no merger, any year up to the latest data). A figure is taken at a month
that depends on what it is (fiscal year: June; census count: April; ZIP Code Business
Patterns: March; yearly population estimate: July; ACS five-year and calendar-year figures:
December), so a calendar-year or ACS figure for the closing year is not "before".
"""

from __future__ import annotations

import functools
import hashlib
import json
import statistics
from collections.abc import Callable
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Any

import yaml

from . import income, load, match, provenance, readings
from .readings import Endpoint, Style

ALGORITHM = "economics/series"
ALGORITHM_VERSION = "1.1.0"
# provenance.yaml is one record for the directory: comparisons.yaml (`econ match`) and series.yaml (`econ series`).
RECORD_ALGORITHM = "economics/comparison-towns+series"

FIRST_YEAR = 2000  # every yearly line starts here; a source that starts later is a labelled gap before it
HARD_END = 2027  # latest year any source could hold (tax rate listing FY2027)
CENSUS_YEARS = (2000, 2010, 2020)
K_MIN = readings.K_MIN
ACT127_FY = 2026
ROUND = 4

# --- cells ---------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Cell:
    """One year of one line: a value (or a gap with its reason) and what is known about it."""

    value: float | None
    moe: float | None = None
    gap: str | None = None
    basis: str | None = None
    period_start: int | None = None
    method: str | None = None
    rough: bool = False


def _r(x: float | None, nd: int = ROUND) -> float | None:
    """Round for a stable, compact file; None stays None."""
    return None if x is None else round(float(x), nd)


def gap(reason: str, **kw: Any) -> Cell:
    return Cell(None, gap=reason, **kw)


def point(year: int, c: Cell) -> dict[str, Any]:
    out: dict[str, Any] = {"year": year, "value": c.value, "moe": c.moe, "gap_reason": c.gap}
    for k in ("basis", "period_start", "method"):
        if getattr(c, k) is not None:
            out[k] = getattr(c, k)
    if c.rough:
        out["rough"] = True
    return out


# --- the inputs ------------------------------------------------------------------------------------


@dataclass
class Data:
    """Everything the builders read, as plain dicts keyed by town slug (see :meth:`from_root`)."""

    dec: dict[str, dict[int, dict[str, Any]]] = field(default_factory=dict)
    acs: dict[str, dict[int, dict[str, tuple[Any, Any, Any]]]] = field(default_factory=dict)  # (estimate, moe, reason)
    pep: dict[str, dict[int, int | None]] = field(default_factory=dict)
    tax: dict[str, dict[tuple[int, str], dict[str, Any]]] = field(default_factory=dict)
    zbp: dict[str, dict[int, dict[str, Any]]] = field(default_factory=dict)
    dol: dict[str, dict[int, dict[str, Any]]] = field(default_factory=dict)
    dol_missing: dict[str, list[int]] = field(default_factory=dict)
    sos: dict[str, dict[str, dict[int, dict[str, Any]]]] = field(default_factory=dict)
    sos_cov: dict[str, dict[str, Any]] = field(default_factory=dict)
    brackets: dict[str, dict[str, Any]] = field(default_factory=dict)
    bounds: list[dict[str, Any]] = field(default_factory=list)

    @staticmethod
    def from_root(root: Path | None = None) -> "Data":
        return _load_data(str((Path(root) if root is not None else load.repo_root()).resolve()))


@functools.lru_cache(maxsize=2)
def _load_data(root_str: str) -> Data:
    """Read the warehouse once per process. Cached by path: the files are not edited during a run."""
    root = Path(root_str)
    d = Data()
    for r in load.decennial(root).iter_rows(named=True):
        d.dec.setdefault(r["entity"], {})[r["year"]] = r
    for r in load.acs(root).iter_rows(named=True):
        d.acs.setdefault(r["entity"], {}).setdefault(r["year"], {})[r["measure"]] = (
            r["estimate"], r["moe"], r["blank_reason"])
    for r in load.pep(root).iter_rows(named=True):
        d.pep.setdefault(r["entity"], {})[r["year"]] = r["population"]
    for r in load.tax(root).iter_rows(named=True):
        d.tax.setdefault(r["entity"], {})[(r["year"], r["source"])] = r
    for r in load.zbp(root).iter_rows(named=True):
        d.zbp.setdefault(r["entity"], {})[r["year"]] = r
    for r in load.dol(root).iter_rows(named=True):
        d.dol.setdefault(r["entity"], {})[r["year"]] = r
    d.dol_missing = load.dol_missing_years(root)
    for r in load.sos(root).iter_rows(named=True):
        d.sos.setdefault(r["entity"], {}).setdefault(r["group"], {})[r["year"]] = r
    d.sos_cov = load.sos_coverage(root)
    b = load.income_brackets(root)
    d.brackets, d.bounds = b["towns"], b["bounds"]
    return d


def _span(table: dict[str, Any]) -> tuple[int, int] | None:
    years = [y for per in table.values() for y in per]
    years = [y[0] if isinstance(y, tuple) else y for y in years]
    return (min(years), max(years)) if years else None


def _label(slug: str) -> str:
    return slug.split("/", 1)[-1].replace("-", " ").title()


# --- combining towns ---------------------------------------------------------------------------------


def sum_cells(per_town: list[dict[int, Cell]], labels: list[str]) -> dict[int, Cell]:
    """Sum counts across towns, year by year. One blank town makes the year a labelled gap.

    The margin of a sum is the root of the summed squares, and null if any input margin is null.
    A single town's cells are returned as they are.
    """
    if len(per_town) == 1:
        return per_town[0]
    out: dict[int, Cell] = {}
    for y in sorted({y for d in per_town for y in d}):
        cs = [d.get(y) for d in per_town]
        blanks = [f"{lab}: {c.gap if c is not None and c.gap else 'no figure'}"
                  for lab, c in zip(labels, cs) if c is None or c.value is None]
        if blanks:
            out[y] = gap("; ".join(blanks))
            continue
        first = cs[0]
        assert first is not None
        out[y] = Cell(sum(c.value for c in cs if c is not None), moe=income.sum_margins([c.moe for c in cs if c]),
                      basis=first.basis, period_start=first.period_start)
    return out


def _combine(builder: Callable[[Data, str, list[int]], dict[int, Cell]]):
    """A count measure: build each town, then sum."""

    def build(data: Data, towns: list[str], years: list[int]) -> dict[int, Cell]:
        return sum_cells([builder(data, t, years) for t in towns], [_label(t) for t in towns])

    return build


def relative_index(rate: float | None, cla: float | None, base: float | None) -> float | None:
    """Equalized rate over that year's statewide base: ``rate * CLA / base``. None if anything is missing."""
    if rate is None or cla is None or not base:
        return None
    return rate * cla / base


def weighted_average(pairs: list[tuple[float | None, float | None]]) -> float | None:
    """Average of ``(value, weight)`` pairs weighted by weight; None if any is missing or the weights sum to 0."""
    if any(v is None or w is None for v, w in pairs):
        return None
    total = sum(w for _, w in pairs)  # type: ignore[misc]
    if not total:
        return None
    return sum(v * w for v, w in pairs) / total  # type: ignore[operator,misc]


# --- coverage words ----------------------------------------------------------------------------------


def _outside(source: str, lo: int, hi: int) -> str:
    return f"Outside the years {source} covers ({lo} to {hi})."


ACS_REASONS = {
    "suppressed": "The Census Bureau did not publish this figure (suppressed).",
    "not_computed": "The Census Bureau did not compute this figure for this period.",
}

# --- builders: decennial, ACS, estimates --------------------------------------------------------------

Comp = dict[str, Any]  # num, den, moe_num, moe_den, basis, period_start


def _dec_value(data: Data, e: str, y: int, *keys: str) -> tuple[float | None, str | None]:
    row = data.dec.get(e, {}).get(y)
    if row is None:
        return None, f"No census count for {y} in the file."
    vals = [row.get(k) for k in keys]
    if any(v is None for v in vals):
        return None, f"The {y} census file has no figure for this town ({', '.join(keys)})."
    return sum(vals), None  # type: ignore[arg-type]


def _ratio(comp_fn: Callable[[Data, str, int], Comp | str]):
    """A share measure: build numerator and denominator for each town, sum them, then divide.

    ``comp_fn`` returns a component dict, or a string (the gap reason). The share is in percent
    (0 to 100); its margin, when every input has one, uses the Census proportion formula on the
    summed counts (margins of the sums are the root of the summed squares).
    """

    def build(data: Data, towns: list[str], years: list[int]) -> dict[int, Cell]:
        out: dict[int, Cell] = {}
        for y in years:
            comps = [comp_fn(data, t, y) for t in towns]
            blanks = [f"{_label(t)}: {c}" if len(towns) > 1 else str(c) for t, c in zip(towns, comps) if isinstance(c, str)]
            if blanks:
                out[y] = gap("; ".join(blanks))
                continue
            cs: list[Comp] = comps  # type: ignore[assignment]
            num, den = sum(c["num"] for c in cs), sum(c["den"] for c in cs)
            if not den:
                out[y] = gap("The total is zero, so there is no share.")
                continue
            m_num = income.sum_margins([c["moe_num"] for c in cs])
            m_den = income.sum_margins([c["moe_den"] for c in cs])
            moe = income.share_margin(num, den, m_num, m_den)
            out[y] = Cell(_r(100 * num / den), moe=_r(100 * moe) if moe is not None else None,
                          basis=cs[0]["basis"], period_start=cs[0].get("period_start"))
        return out

    return build


def _dec_comp(num_keys: tuple[str, ...], den_keys: tuple[str, ...]) -> Callable[[Data, str, int], Comp | str]:
    def comp(data: Data, e: str, y: int) -> Comp | str:
        if y not in CENSUS_YEARS:
            return f"Census counts exist for {', '.join(map(str, CENSUS_YEARS))} only."
        n, why = _dec_value(data, e, y, *num_keys)
        if why:
            return why
        dn, why = _dec_value(data, e, y, *den_keys)
        if why:
            return why
        return {"num": n, "den": dn, "moe_num": None, "moe_den": None, "basis": "census_count"}

    return comp


def _acs_get(data: Data, e: str, y: int, measure: str) -> tuple[float, float | None] | str:
    per = data.acs.get(e, {}).get(y)
    if per is None:
        span = _span(data.acs)
        if span and not (span[0] <= y <= span[1]):
            return f"ACS five-year estimates held here run from the period ending {span[0]} to the one ending {span[1]}."
        return "No ACS estimate for this town and period."
    cell = per.get(measure)
    if cell is None:
        return f"No ACS {measure} in the file for this period."
    est, moe, reason = cell
    if est is None:
        return ACS_REASONS.get(reason, f"No estimate ({reason}).")
    return est, moe


def _acs_comp(num: str, den: str) -> Callable[[Data, str, int], Comp | str]:
    def comp(data: Data, e: str, y: int) -> Comp | str:
        n, d = _acs_get(data, e, y, num), _acs_get(data, e, y, den)
        if isinstance(n, str):
            return n
        if isinstance(d, str):
            return d
        return {"num": n[0], "den": d[0], "moe_num": n[1], "moe_den": d[1], "basis": "acs_5yr", "period_start": y - 4}

    return comp


def _poverty_comp(data: Data, e: str, y: int) -> Comp | str:
    if y == 2000:
        n, why = _dec_value(data, e, y, "below_poverty")
        d, why2 = _dec_value(data, e, y, "poverty_universe")
        if why or why2:
            return why or why2  # type: ignore[return-value]
        return {"num": n, "den": d, "moe_num": None, "moe_den": None, "basis": "decennial_sample"}
    return _acs_comp("below_poverty", "poverty_universe")(data, e, y)


def _acs_single(measure: str) -> Callable[[Data, str, list[int]], dict[int, Cell]]:
    def build(data: Data, e: str, years: list[int]) -> dict[int, Cell]:
        out: dict[int, Cell] = {}
        for y in years:
            got = _acs_get(data, e, y, measure)
            out[y] = gap(got) if isinstance(got, str) else Cell(_r(got[0], 4), moe=got[1], basis="acs_5yr", period_start=y - 4)
        return out

    return build


def _build_gini(data: Data, towns: list[str], years: list[int]) -> dict[int, Cell] | None:
    if len(towns) > 1:
        return None  # a Gini index cannot be summed; each town is shown on its own
    return _acs_single("gini")(data, towns[0], years)


def _median_single(data: Data, e: str, y: int) -> Cell:
    if y == 2000:
        v, why = _dec_value(data, e, y, "median_hh_income")
        return gap(why) if why else Cell(v, basis="decennial_sample")
    got = _acs_get(data, e, y, "median_hh_income")
    return gap(got) if isinstance(got, str) else Cell(got[0], moe=got[1], basis="acs_5yr", period_start=y - 4)


def _brackets_for(data: Data, e: str, y: int) -> list[float] | None:
    b = data.brackets.get(e)
    if not b:
        return None
    return b.get("decennial_2000") if y == 2000 else (b.get("acs") or {}).get(y)


def _build_median(data: Data, towns: list[str], years: list[int]) -> dict[int, Cell]:
    """Published median for one town; for several, the median of the summed brackets of ONE period."""
    out: dict[int, Cell] = {}
    for y in years:
        if len(towns) == 1:
            out[y] = _median_single(data, towns[0], y)
            continue
        rows = [_brackets_for(data, t, y) for t in towns]
        missing = [_label(t) for t, r in zip(towns, rows) if r is None]
        if missing:
            out[y] = gap(f"No income brackets for {', '.join(missing)} in the {y} period, and brackets are never mixed across periods.")
            continue
        summed = income.sum_brackets(rows)  # type: ignore[arg-type]
        med = income.median_from_brackets(
            [{"lower": b["lower"], "upper": b["upper"], "households": n} for b, n in zip(data.bounds, summed)])
        if med is None:
            out[y] = gap("The middle household is in the open-ended top bracket, or there are no households.")
            continue
        out[y] = Cell(_r(med, 2), basis="decennial_sample" if y == 2000 else "acs_5yr",
                      period_start=None if y == 2000 else y - 4, method="bracket_interpolation", rough=True)
    return out


def _build_pep(data: Data, e: str, years: list[int]) -> dict[int, Cell]:
    out: dict[int, Cell] = {}
    span = _span(data.pep)
    for y in years:
        v = data.pep.get(e, {}).get(y)
        if v is not None:
            out[y] = Cell(v, basis="pep_estimate")
        elif span and not (span[0] <= y <= span[1]):
            out[y] = gap(_outside("the Census yearly estimates", *span))
        else:
            out[y] = gap("The Census yearly estimates have no figure for this town and year.")
    return out


def _build_population(data: Data, e: str, years: list[int]) -> dict[int, Cell]:
    out: dict[int, Cell] = {}
    for y in years:
        v, why = _dec_value(data, e, y, "total")
        out[y] = gap(why) if why else Cell(v, basis="census_count")
    return out


# --- builders: business ----------------------------------------------------------------------------------


def _build_zbp(data: Data, e: str, years: list[int]) -> dict[int, Cell]:
    span = _span(data.zbp)
    out: dict[int, Cell] = {}
    for y in years:
        row = data.zbp.get(e, {}).get(y)
        if row is not None:
            v = row.get("establishments")
            out[y] = Cell(v, basis="zbp_zip_count") if v is not None else gap(
                row.get("gap_reason") or "No count for this town and year.")
        elif span and not (span[0] <= y <= span[1]):
            out[y] = gap(_outside("ZIP Code Business Patterns", *span))
        else:
            out[y] = gap("ZIP Code Business Patterns has no row for this town and year.")
    return out


def _dol_builder(field_: str, what: str) -> Callable[[Data, str, list[int]], dict[int, Cell]]:
    def build(data: Data, e: str, years: list[int]) -> dict[int, Cell]:
        span = _span(data.dol)
        out: dict[int, Cell] = {}
        for y in years:
            row = data.dol.get(e, {}).get(y)
            if row is not None:
                v = row.get(field_)
                if v is not None:
                    out[y] = Cell(v, basis="dol_qcew")
                elif field_.startswith("private_"):
                    out[y] = gap("The Department of Labor file has no private-employers row for this town and year.")
                else:
                    out[y] = gap(row.get("gap_reason") or f"The Department of Labor file has no {what} for this town and year.")
            elif y in set(data.dol_missing.get(e, [])):
                out[y] = gap("The Department of Labor file has no row for this town in this year.")
            elif e not in data.dol:
                out[y] = gap("The Department of Labor file has no rows for this town.")
            elif span and not (span[0] <= y <= span[1]):
                out[y] = gap(_outside("the Department of Labor file", *span))
            else:
                out[y] = gap("The Department of Labor file has no row for this town in this year.")
        return out

    return build


def _sos_builder(group: str, kind: str, field_: str) -> Callable[[Data, str, list[int]], dict[int, Cell]]:
    """Registrations formed or ended. Inside the file's coverage a year with nothing is 0; outside it is a gap."""

    def build(data: Data, e: str, years: list[int]) -> dict[int, Cell]:
        cov = (data.sos_cov.get(group) or {}).get(kind)
        out: dict[int, Cell] = {}
        for y in years:
            if cov is None or not (cov[0] <= y <= cov[1]):
                basis = (data.sos_cov.get(group) or {}).get("basis") or ""
                out[y] = gap(f"The Secretary of State file covers {kind} counts for {cov[0]} to {cov[1]} only. {basis}".strip()
                             if cov else "The Secretary of State file is not held.")
                continue
            if e not in data.sos or group not in data.sos[e]:
                out[y] = gap("The Secretary of State file has no counts for this town.")
                continue
            row = data.sos[e][group].get(y)
            v = 0 if row is None else row.get(field_)
            out[y] = Cell(v, basis="sos_registry") if v is not None else gap(
                "The Secretary of State file has no count for this town and year.")
        return out

    return build


# --- builders: school taxes ---------------------------------------------------------------------------------

HISTORY, LISTING = "tax-rates-history", "tax-rates"
LAST_BASE_YEAR = 2020
NO_BASE = (
    "No statewide base rate is held for FY{y}: the Tax Department annual reports held here end with FY2020, "
    "and the rate listings print town rates only."
)


def _tax_cell(data: Data, e: str, y: int, kind: str) -> tuple[Cell, float | None]:
    """The relative tax index for one town and fiscal year, and the weight (equalized grand list)."""
    rows = data.tax.get(e, {})
    rate_key, base_key = (("homestead_rate", "statewide_base_rate") if kind == "homestead"
                          else ("nonresidential_rate", "statewide_base_nonres_rate"))
    if y > LAST_BASE_YEAR:
        return gap(NO_BASE.format(y=y)), None
    hist = rows.get((y, HISTORY))
    if hist is None:
        first = min((yy for (yy, s) in rows if s == HISTORY), default=None)
        return gap(f"No Tax Department annual report row for FY{y}." if first is None or y >= first else
                   f"The Tax Department annual reports held here start with FY{first}."), None
    weight = hist.get("equalized_grand_list")
    if y == 2020:
        # The annual report and the rate listing print different CLAs for FY2020 (the listing's equals the
        # report's FY2019 CLA for most towns). The Tax Department's own listing is used; see series-method.md.
        listing = rows.get((y, LISTING))
        if listing is None or listing.get(rate_key) is None or listing.get("cla") is None:
            return gap("No row for this town in the Tax Department's FY2020 rate listing, and the annual report's "
                       "different FY2020 CLA is not used in its place."), weight
        rate, cla, basis = listing[rate_key], listing["cla"], "rate_listing_cla"
    else:
        rate, cla, basis = hist.get(rate_key), hist.get("cla"), "annual_report_cla"
    if rate is None or cla is None:
        return gap(hist.get("gap_reason") or "The Tax Department report prints no rate or CLA for this town and year."), weight
    base = hist.get(base_key)
    if not base:
        return gap(f"The FY{y} Tax Department report does not print the statewide base "
                   f"{'homestead' if kind == 'homestead' else 'nonresidential'} rate."), weight
    return Cell(_r(relative_index(rate, cla, base)), basis=basis), weight


def _tax_builder(kind: str):
    def build(data: Data, towns: list[str], years: list[int]) -> dict[int, Cell]:
        out: dict[int, Cell] = {}
        for y in years:
            got = [_tax_cell(data, t, y, kind) for t in towns]
            if len(towns) == 1:
                out[y] = got[0][0]
                continue
            blanks = [f"{_label(t)}: {c.gap or 'no figure'}" for t, (c, _) in zip(towns, got) if c.value is None]
            if blanks:
                out[y] = gap("; ".join(blanks))
                continue
            avg = weighted_average([(c.value, w) for c, w in got])
            out[y] = gap("An equalized grand list is missing, so the towns cannot be weighted.") if avg is None else Cell(
                _r(avg), basis=got[0][0].basis, method="weighted_by_equalized_grand_list")
        return out

    return build


def _build_spending(data: Data, towns: list[str], years: list[int]) -> dict[int, Cell] | None:
    if len(towns) > 1:
        return None  # equalized pupil counts are not held, so two towns' spending cannot be weighted
    e = towns[0]
    rows = data.tax.get(e, {})
    hist_years = sorted(yy for (yy, s) in rows if s == HISTORY)
    out: dict[int, Cell] = {}
    for y in years:
        row = rows.get((y, HISTORY))
        if row is not None and row.get("spending_per_equalized_pupil") is not None:
            out[y] = Cell(_r(row["spending_per_equalized_pupil"], 2), basis="aoe_spending")
        elif row is not None:
            out[y] = gap(row.get("spending_gap_reason") or "No AOE spending figure for this town and year.")
        elif hist_years and y < hist_years[0]:
            out[y] = gap(f"AOE spending per equalized pupil is held from FY{hist_years[0]} on.")
        else:
            out[y] = gap("No AOE spending per equalized pupil is held for this year.")
    return out


# --- measures ------------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Measure:
    id: str
    group: str
    title: str
    unit: str  # count | share | dollars | index | rate
    style: Style
    kind: str  # census (points only at census years) | yearly (one point per year)
    end_month: int  # month a figure is taken, for before/after
    build: Callable[[Data, list[str], list[int]], dict[int, Cell] | None]
    source_keys: tuple[str, ...]
    precision: str  # exact | survey | estimate | records
    survey: bool = False
    parts: bool = False  # show each town of a combined case on its own line too
    notes: tuple[str, ...] = ()


CEN = "warehouse/census/decennial-town.yaml"
ACS = "warehouse/census/acs5-town.yaml"
BRK = "warehouse/census/income-brackets-town.yaml"
PEP = "warehouse/census/pep-town-yearly.yaml"
ZBP = "warehouse/business/zbp-town.yaml"
DOL = "warehouse/business/dol-qcew-town.yaml"
SOS = "warehouse/business/sos-town.yaml"
TAXH = "warehouse/tax-rates-history/fy*.yaml"
TAXC = "warehouse/tax-rates/fy*.yaml"

PCT_PTS = Style("percentage points", 1)
ACS_NOTE = "A five-year survey estimate. The year shown is the last year of the five. The margin of error is drawn."
COUNT_NOTE = "A census count of everyone, not an estimate."
SOS_NOTE = ("Counted by the town of the principal office in Vermont. Out-of-state and unplaced registrations are not "
            "counted. Registrations are not businesses: a registration can be an inactive shell or a side name.")
DOL_NOTE = ("Jobs and employers covered by Vermont unemployment insurance. School staff are local-government "
            "employees, so they are in the all-employers figure and not in the private-only one.")
TAX_NOTE = ("Equalized rate: the billed education rate times the common level of appraisal (CLA), divided by the "
            "statewide base rate for that year. 1.00 is the state's base. The Tax Department's own numbers; "
            "AOE is not used for rates. FY2020 takes its CLA from the Department's rate listing, not the annual "
            "report (see the method notes). Plymouth FY2012 has a printed CLA of 118.74 percent; it is charted as printed.")


def _share(id_: str, title: str, comp: Callable[..., Any]) -> Measure:
    return Measure(id_, "people", title, "share", PCT_PTS, "census", 4, _ratio(comp), (CEN,), "exact",
                   notes=(COUNT_NOTE, "Share of all people in town, in percent."))


def _dec_ratio(num: tuple[str, ...], den: tuple[str, ...]) -> Callable[..., Any]:
    return _dec_comp(num, den)


def _make_measures() -> dict[str, Measure]:
    ms: list[Measure] = [
        Measure("population", "people", "People living in town (census count)", "count", Style("people"), "census", 4,
                _combine(_build_population), (CEN,), "exact", notes=(COUNT_NOTE,)),
        Measure("pep", "people", "People living in town (yearly estimate)", "count", Style("people"), "yearly", 7,
                _combine(_build_pep), (PEP,), "estimate",
                notes=("A modelled estimate for July 1 of each year, not a count. It does not equal the census count for the same year.",)),
        _share("under18_share", "Children under 18", _dec_ratio(("under5", "a5_17"), ("total",))),
        _share("age_under5", "Children under 5", _dec_ratio(("under5",), ("total",))),
        _share("age_5_17", "Children and teens, 5 to 17", _dec_ratio(("a5_17",), ("total",))),
        _share("age_18_34", "Adults 18 to 34", _dec_ratio(("a18_34",), ("total",))),
        _share("age_35_64", "Adults 35 to 64", _dec_ratio(("a35_64",), ("total",))),
        _share("age_65plus", "Adults 65 and older", _dec_ratio(("a65plus",), ("total",))),
        Measure("seasonal_share", "people", "Homes used only some of the year (census count)", "share", PCT_PTS,
                "census", 4, _ratio(_dec_ratio(("seasonal_vacant",), ("housing_units",))), (CEN,), "exact",
                notes=(COUNT_NOTE, "Share of all homes that are vacant but kept for seasonal, recreational or occasional use.")),
        Measure("seasonal_share_acs", "people", "Homes used only some of the year (survey estimate)", "share", PCT_PTS,
                "yearly", 12, _ratio(_acs_comp("seasonal_vacant", "housing_units")), (ACS,), "survey", survey=True,
                notes=(ACS_NOTE, "Share of all homes. The margin of a share comes from the margins of its two counts.")),
        Measure("median_income", "money", "Middle household income", "dollars", Style("", 0, "$"), "yearly", 12,
                _build_median, (ACS, CEN, BRK), "survey", survey=True, parts=True,
                notes=(ACS_NOTE, "Dollars of each period's own year (2000 is 1999 dollars); not adjusted for price changes.",
                       "A combined case has no published median. Its median is found from the summed household income "
                       "brackets of one period, and is rough: it has no margin of error.")),
        Measure("poverty_rate", "money", "People living below the poverty line", "rate", PCT_PTS, "yearly", 12,
                _ratio(_poverty_comp), (ACS, CEN), "survey", survey=True,
                notes=(ACS_NOTE, "The 2000 figure is from the census long form and has no margin of error here.")),
        Measure("gini", "money", "Income gap between households (Gini index)", "index", Style("Gini points", 2), "yearly",
                12, _build_gini, (ACS,), "survey", survey=True, parts=True,
                notes=(ACS_NOTE, "0 means every household has the same income; 1 means one household has it all. "
                       "A Gini index cannot be added across towns, so a combined case shows each town on its own.")),
        Measure("zbp_establishments", "businesses", "Places of business (ZIP Code Business Patterns)", "count",
                Style("businesses"), "yearly", 3, _combine(_build_zbp), (ZBP,), "records",
                notes=("Counted by ZIP Code, so only towns where one ZIP Code is at least 80 percent inside the town have a count. "
                       "Employers with at least one worker; sole proprietors with no workers are not counted.",)),
        Measure("dol_establishments", "businesses", "Employers in town (all employers)", "count", Style("employers"),
                "yearly", 12, _combine(_dol_builder("establishments", "employer count")), (DOL,), "records", notes=(DOL_NOTE,)),
        Measure("dol_establishments_private", "businesses", "Employers in town (private employers only)", "count",
                Style("private employers"), "yearly", 12,
                _combine(_dol_builder("private_establishments", "employer count")), (DOL,), "records", notes=(DOL_NOTE,)),
        Measure("dol_employment", "businesses", "Jobs in town (all employers)", "count", Style("jobs"), "yearly", 12,
                _combine(_dol_builder("employment", "job count")), (DOL,), "records",
                notes=(DOL_NOTE, "Average jobs over the year.")),
        Measure("dol_employment_private", "businesses", "Jobs in town (private employers only)", "count",
                Style("private jobs"), "yearly", 12, _combine(_dol_builder("private_employment", "job count")), (DOL,),
                "records", notes=(DOL_NOTE, "Average jobs over the year.")),
        Measure("sos_formed", "businesses", "New business registrations per year", "count",
                Style("new registrations a year"), "yearly", 12,
                _combine(_sos_builder("entity", "formed", "formed")), (SOS,), "records",
                notes=(SOS_NOTE, "Companies, nonprofits and partnerships. Trade names are a separate measure and are not added in.")),
        Measure("sos_ended", "businesses", "Business registrations ended per year", "count",
                Style("registrations ending a year"), "yearly", 12,
                _combine(_sos_builder("entity", "ended", "ended")), (SOS,), "records",
                notes=(SOS_NOTE, "All endings, including ones the state ended for a missed report (counted again on the next line).")),
        Measure("sos_ended_administrative", "businesses", "Business registrations ended by the state per year", "count",
                Style("state-ended registrations a year"), "yearly", 12,
                _combine(_sos_builder("entity", "ended", "ended_administrative")), (SOS,), "records",
                notes=(SOS_NOTE, "The state ended these, usually for a missed annual report. They are also in the line above.")),
        Measure("sos_assumed_formed", "businesses", "New trade names registered per year", "count",
                Style("new trade names a year"), "yearly", 12,
                _combine(_sos_builder("assumed_name", "formed", "formed")), (SOS,), "records",
                notes=(SOS_NOTE, "Trade (assumed) names, where sole proprietors appear. Never added to company registrations.")),
        Measure("sos_assumed_ended", "businesses", "Trade names ended per year", "count",
                Style("trade names ending a year"), "yearly", 12,
                _combine(_sos_builder("assumed_name", "ended", "ended")), (SOS,), "records",
                notes=(SOS_NOTE, "A trade name ends when it expires or the owner closes it.")),
        Measure("tax_homestead_rel", "taxes", "Home school tax rate compared with the state", "index",
                Style("index points", 2), "yearly", 6, _tax_builder("homestead"), (TAXH, TAXC), "records", parts=True,
                notes=(TAX_NOTE,)),
        Measure("tax_nonres_rel", "taxes", "Business and second-home school tax rate compared with the state", "index",
                Style("index points", 2), "yearly", 6, _tax_builder("nonresidential"), (TAXH, TAXC), "records", parts=True,
                notes=(TAX_NOTE,)),
        Measure("spending_per_pupil", "taxes", "School spending per pupil", "dollars", Style("per pupil", 0, "$"), "yearly",
                6, _build_spending, (TAXH,), "records", parts=True,
                notes=("Agency of Education spending per equalized pupil, in dollars of that year (not adjusted for price changes). "
                       "Held for some years only. A town that pays tuition elsewhere still has a figure.",
                       "A combined case has no combined line: two towns' pupil counts are not held, so each town is shown on its own.")),
    ]
    return {m.id: m for m in ms}


MEASURES: dict[str, Measure] = _make_measures()

GROUPS = [
    {"id": "people", "title": "People"},
    {"id": "money", "title": "Money in town"},
    {"id": "businesses", "title": "Businesses"},
    {"id": "taxes", "title": "School taxes"},
]


# --- events, window, which years ----------------------------------------------------------------------------

EVENT_ORDER = ("closure_vote", "last_year_open", "merger_vote", "merger_effective", "act127")
EVENT_LABEL = {
    "closure_vote": "Vote to close the school",
    "last_year_open": "Last school year the school was open",
    "merger_vote": "Vote to join a union school district",
    "merger_effective": "Union school district starts (first fiscal year)",
    "act127": "Act 127 school tax changes start (FY2026)",
}


def last_open_end_year(case: dict[str, Any]) -> int:
    """'2009-10' -> 2010: the year the last school year ends in."""
    return int(str(case["last_year_open"])[:4]) + 1


def case_events(case: dict[str, Any]) -> list[dict[str, Any]]:
    """Closure vote, last year open, merger vote and start (if any) and Act 127, in date order."""
    events: list[dict[str, Any]] = [
        {"kind": "closure_vote", "year": int(case["closure_vote"]["year"])},
        {"kind": "last_year_open", "year": last_open_end_year(case), "school_year": str(case["last_year_open"])},
    ]
    merger = case.get("merger")
    if merger:
        if (merger.get("vote") or {}).get("year"):
            events.append({"kind": "merger_vote", "year": int(merger["vote"]["year"])})
        if merger.get("effective_fy"):
            events.append({"kind": "merger_effective", "year": int(merger["effective_fy"])})
    events.append({"kind": "act127", "year": ACT127_FY})
    for e in events:
        e["label"] = EVENT_LABEL[e["kind"]]
    return sorted(events, key=lambda e: (e["year"], EVENT_ORDER.index(e["kind"])))


def case_window(case: dict[str, Any], events: list[dict[str, Any]], latest_data_year: int) -> dict[str, Any]:
    """The study window. ``town_alone_end`` is the merger's first fiscal year, or the latest data year.

    ``town_alone_last_year`` is the last year counted as town alone (one less than the merger's
    first fiscal year, since a union district starts on 1 July).
    """
    merger_fy = next((e["year"] for e in events if e["kind"] == "merger_effective"), None)
    if merger_fy is not None and merger_fy <= latest_data_year:
        end, last = merger_fy, merger_fy - 1
    else:
        end = last = latest_data_year
    return {
        "before_start": FIRST_YEAR,
        "closure": last_open_end_year(case),
        "closure_vote": int(case["closure_vote"]["year"]),
        "merger_effective": merger_fy,
        "town_alone_end": end,
        "town_alone_last_year": last,
        "latest_data_year": latest_data_year,
    }


def endpoint_years(end_month: int, case_cells: dict[int, Cell] | None, comps: list[dict[int, Cell] | None], *,
                   last_open_end: int, merger_fy: int | None, k_min: int = K_MIN) -> tuple[int | None, int | None]:
    """The before and after years for one measure (see the module docstring).

    A year is usable when the case has a value and at least ``k_min`` comparison towns do.
    Before: the latest usable year whose figure was taken on or before 30 June of
    ``last_open_end`` (the year the last school year ends in). After: the latest usable year
    whose figure was taken before the union district started on 1 July of ``merger_fy - 1``
    (``merger_fy`` is the union's first fiscal year); with no merger, the latest usable year.
    ``end_month`` is the month of the year the figure is taken (fiscal year: 6).
    """
    early = end_month <= 6
    cut0 = last_open_end if early else last_open_end - 1
    cut1 = None if merger_fy is None else (merger_fy - 1 if early else merger_fy - 2)

    def usable(y: int) -> bool:
        c = (case_cells or {}).get(y)
        if c is None or c.value is None:
            return False
        n = sum(1 for d in comps if d and (d.get(y) is not None and d[y].value is not None))
        return n >= k_min

    years = sorted(y for y in (case_cells or {}) if usable(y))
    y0 = max((y for y in years if y <= cut0), default=None)
    y1 = max((y for y in years if cut1 is None or y <= cut1), default=None)
    return y0, y1


# --- one case --------------------------------------------------------------------------------------------------


def _med(values: list[float]) -> float:
    return statistics.median(values)


def _changes(m: Measure, subjects: dict[str, tuple[str, dict[int, Cell]]], comps: dict[str, dict[int, Cell] | None],
             last_open_end: int, merger_fy: int | None) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    comp_cells = [c for c in comps.values() if c]
    for subject, (label, cells) in subjects.items():
        y0, y1 = endpoint_years(m.end_month, cells, comp_cells, last_open_end=last_open_end, merger_fy=merger_fy)
        e0 = e1 = None
        changes: list[float] = []
        if y0 is not None and y1 is not None:
            c0, c1 = cells[y0], cells[y1]
            e0 = Endpoint(y0, c0.value, c0.moe, c0.period_start)  # type: ignore[arg-type]
            e1 = Endpoint(y1, c1.value, c1.moe, c1.period_start)  # type: ignore[arg-type]
            for d in comp_cells:
                a, b = d.get(y0), d.get(y1)
                if a is not None and b is not None and a.value is not None and b.value is not None:
                    changes.append(b.value - a.value)
        rough = bool(y0 is not None and y1 is not None and (cells[y0].rough or cells[y1].rough))
        rd = readings.read(label, m.style, survey=m.survey, y0=e0, y1=e1, comparison_changes=changes, rough=rough)
        # Numbers are given whenever a comparison was possible (a change, or a change inside the margin of error).
        usable = rd.kind != readings.NOT_ENOUGH and e0 is not None and e1 is not None
        case_change = _r(e1.value - e0.value) if usable else None  # type: ignore[union-attr]
        med = _r(_med(changes)) if usable else None
        out.append({
            "subject": subject, "label": label, "y0": y0, "y1": y1,
            "case_change": case_change, "comparison_median_change": med, "comparison_n": len(changes),
            "difference": _r(case_change - med) if rd.kind == readings.CHANGE and case_change is not None and med is not None else None,
            "kind": rd.kind, "reading": rd.text,
        })
    return out


def _school_evidence(comp: dict[str, Any], name: str) -> dict[str, Any]:
    ev = comp.get("school_evidence")
    if not ev:
        return {"status": "none", "note": comp.get("school_evidence_note")}
    unverified = [
        {k: s.get(k) for k in ("ps_id", "name_as_published", "placement_basis", "source", "verified", "shared_with")
         if s.get(k) is not None}
        for s in ev.get("schools") or []
        if s.get("placement_basis") == "user_statement" or s.get("verified") is False
    ]
    if unverified:
        notes = [sc.get("note") for sc in ev.get("schools") or [] if sc.get("note") and (
            sc.get("placement_basis") == "user_statement" or sc.get("verified") is False)]
        return {"status": "user_statement_unverified", "unverified_schools": unverified,
                "note": " ".join(notes) or f"The documents do not place the flagged school in {name} alone."}
    return {"status": "documented"}


def _comparison_details(cmp_case: dict[str, Any], names: dict[str, str]) -> list[dict[str, Any]]:
    checks = {t["entity"]: t for t in (cmp_case.get("pool_checks") or {}).get("towns") or []}
    warnings = set((cmp_case.get("pool_checks") or {}).get("warnings") or [])
    out = []
    for c in cmp_case["comparisons"]:
        e = c["entity"]
        chk = checks.get(e) or {}
        d: dict[str, Any] = {
            "entity": e, "name": names.get(e, _label(e)), "rank": c.get("rank"), "distance": c.get("distance"),
            "selection": c.get("selection", "distance"),
        }
        for k in ("replaces", "reason", "decided_by", "decided_on"):
            if c.get(k) is not None:
                d[k] = c[k]
        d["school_evidence"] = _school_evidence(c, d["name"])
        d["pool_check"] = {
            "warning": e in warnings,
            **{k: chk.get(k) for k in ("ratio_2000", "ratio_2020", "within_factor_3_2000", "within_factor_3_2020")},
        }
        out.append(d)
    return out


def _removed(cmp_case: dict[str, Any], names: dict[str, str]) -> list[dict[str, Any]]:
    """The towns the user took out of the case's comparisons. They are named here and nowhere else in the case:
    no line, no median input, no warning."""
    return [{**r, "name": names.get(r["entity"], _label(r["entity"]))} for r in cmp_case.get("removed") or []]


def _trim(cells: dict[int, Cell] | None, end: int) -> dict[int, Cell] | None:
    return None if cells is None else {y: c for y, c in cells.items() if y <= end}


def build_case(case: dict[str, Any], cmp_case: dict[str, Any], data: Data, names: dict[str, str]) -> dict[str, Any]:
    """One case's series, comparison medians, changes and readings. See the module docstring."""
    towns = list(case["towns"])
    case_id = case["case_id"]
    label = case["label"]
    comps = [c["entity"] for c in cmp_case["comparisons"]]
    multi = len(towns) > 1

    raw: dict[str, dict[str, Any]] = {}
    for mid, m in MEASURES.items():
        years = list(CENSUS_YEARS) if m.kind == "census" else list(range(FIRST_YEAR, HARD_END + 1))
        raw[mid] = {
            "case": m.build(data, towns, years),
            "comps": {e: m.build(data, [e], years) for e in comps},
            "parts": {t: m.build(data, [t], years) for t in towns} if (multi and m.parts) else {},
        }

    end = max((y for r in raw.values() for d in [r["case"], *r["comps"].values(), *r["parts"].values()]
               if d for y, c in d.items() if c.value is not None), default=FIRST_YEAR)
    events = case_events(case)
    window = case_window(case, events, end)
    merger_fy = next((e["year"] for e in events if e["kind"] == "merger_effective"), None)
    last_open_end = last_open_end_year(case)
    details = _comparison_details(cmp_case, names)
    flagged = [d for d in details if d["school_evidence"]["status"] == "user_statement_unverified"]
    win = cmp_case.get("window") or {}
    case_notes: list[str] = []
    for d in flagged:
        schools = d["school_evidence"]["unverified_schools"]
        shared = sorted({names.get(s, _label(s)) for sc in schools for s in sc.get("shared_with", [])})
        ids = ", ".join(sc["ps_id"] for sc in schools)
        case_notes.append(
            f"{d['name']}: the school evidence for its last window years rests partly on a user statement that is "
            f"not verified ({ids}{'; shared with ' + ', '.join(shared) if shared else ''}). The documents do not place "
            f"that school in {d['name']} alone (see comparison_details). This case's window is {win.get('first_year')} "
            f"to {win.get('last_year')}; the town-alone window ends {window['town_alone_last_year']}.")
    if multi:
        case_notes.append(f"{label} is one combined area: counts are summed, shares are recomputed from the sums, and "
                          "margins of error are the root of the summed squares.")

    measures: dict[str, Any] = {}
    for mid, m in MEASURES.items():
        r = raw[mid]
        cells_case = _trim(r["case"], end) if m.kind == "yearly" else r["case"]
        cells_comps = {e: (_trim(d, end) if m.kind == "yearly" else d) for e, d in r["comps"].items()}
        cells_parts = {t: (_trim(d, end) if m.kind == "yearly" else d) for t, d in r["parts"].items()}
        years = sorted({y for d in [cells_case, *cells_comps.values(), *cells_parts.values()] if d for y in d})
        lines: dict[str, list[dict[str, Any]]] = {}
        if cells_case is not None:
            lines[case_id] = [point(y, cells_case[y]) for y in sorted(cells_case)]
        for e, d in cells_comps.items():
            lines[e] = [point(y, d[y]) for y in sorted(d)]
        parts = {t: [point(y, d[y]) for y in sorted(d)] for t, d in cells_parts.items()}

        median: list[dict[str, Any]] = []
        for y in years:
            vals = [d[y].value for d in cells_comps.values() if d and y in d and d[y].value is not None]
            median.append({"year": y, "value": _r(_med(vals)) if len(vals) >= K_MIN else None, "n": len(vals)})

        if cells_case is not None:
            subjects = {case_id: (label, cells_case)}
        else:
            subjects = {t: (names.get(t, _label(t)), d) for t, d in cells_parts.items()}
        changes = _changes(m, subjects, cells_comps, last_open_end, merger_fy)

        has_case = any(c.value is not None for d in [cells_case, *cells_parts.values()] if d for c in d.values())
        measures[mid] = {
            "title": m.title, "group": m.group, "unit": m.unit, "unit_label": m.style.unit_phrase or m.style.prefix,
            "precision": m.precision, "survey": m.survey,
            "x_range": {"first": years[0] if years else None, "last": years[-1] if years else None},
            "source_keys": list(m.source_keys),
            "notes": [*m.notes, *case_notes],
            "case_line": case_id if cells_case is not None else None,
            "lines": lines, "parts": parts, "comparison_median": median,
            "changes": changes, "reading": " ".join(dict.fromkeys(c["reading"] for c in changes)),
            "has_values": {
                "case": has_case,
                "comparison_towns": sum(1 for d in cells_comps.values() if d and any(c.value is not None for c in d.values())),
            },
        }

    out: dict[str, Any] = {
        "town": case_id, "case_id": case_id, "label": label, "towns": towns, "status": case.get("status"),
        "approved_by": case.get("approved_by"), "approved_on": case.get("approved_on"),
        "names": {t: names.get(t, _label(t)) for t in [*towns, *comps]},
        "comparisons": comps, "comparison_details": details, "removed": _removed(cmp_case, names),
        "pool_check_warnings": [d["entity"] for d in details if d["pool_check"]["warning"]],
        "comparison_window": win or None,
        "events": events, "window": window, "measures": measures,
    }
    return out


# --- the document ---------------------------------------------------------------------------------------------


METHOD_NOTES = {
    "before_after": (
        "Before: the latest year in which the case and at least three comparison towns have a value, taken on or "
        "before 30 June of the year the last school year ended. After: the latest such year before the union "
        "district started (1 July of the year before the merger's first fiscal year), or the latest year with data "
        "when there was no merger. Months a figure is taken: fiscal year June, census count April, ZIP Code "
        "Business Patterns March, yearly population estimate July, ACS five-year and calendar-year figures December."),
    "comparison": (
        "Comparison change: the median of the comparison towns' own changes between the same two years; at least "
        "three towns must have both years."),
    "difference": (
        "difference is the case change minus the comparison median change. It is a number to read beside the two "
        "changes, not an effect, and it is only given when the reading is a change."),
    "tax_cla": (
        "FY2020 CLA: the annual report (warehouse/tax-rates-history) and the rate listing (warehouse/tax-rates) agree on "
        "every rate and disagree on CLA for every town. The listing's FY(N) CLA equals the annual report's FY(N-1) CLA for "
        "most towns, and the listing's CLA is the one that makes rate times CLA the same for towns of one district. "
        "The Tax Department's own FY2020 listing is used. FY2019 and earlier use the annual report's CLA, so the "
        "index has a one-year change of definition at FY2020. See docs/economics/series-method.md."),
    "tax_base": (
        "The statewide base rate is held for FY2007 to FY2020 only (Tax Department annual reports). From FY2021 the "
        "index is a labelled gap."),
}


def build_document(root: Path | None = None) -> tuple[dict[str, Any], list[Path]]:
    """The whole series document and the files it was built from."""
    base = Path(root) if root is not None else load.repo_root()
    data = Data.from_root(base)
    cmp_path = base / "derived" / "economics" / "comparisons.yaml"
    cmp_doc = yaml.safe_load(cmp_path.read_text(encoding="utf-8"))
    registry = {c["case_id"]: c for c in load.closure_cases(base)}
    names = {r["slug"]: r["name"].title() for r in
             json.loads((base / "registry" / "entities" / "town.json").read_text(encoding="utf-8"))["records"]}
    cases = []
    for cc in cmp_doc["cases"]:
        if cc.get("status") != "approved":
            continue
        reg = registry.get(cc["case_id"])
        if reg is None or reg.get("status") != "approved":
            raise ValueError(f"{cc['case_id']} is approved in comparisons.yaml but not in registry/school-closures.yaml")
        cases.append(build_case(reg, cc, data, names))
    doc: dict[str, Any] = {
        "schema_version": "1.0",
        "method": {
            "algorithm": ALGORITHM, "algorithm_version": ALGORITHM_VERSION, "k_min": K_MIN,
            "first_year": FIRST_YEAR, "comparisons_from": "derived/economics/comparisons.yaml",
            "readings": [readings.TEMPLATE_CHANGE, readings.TEMPLATE_CANT_TELL, readings.TEMPLATE_NOT_ENOUGH],
            **METHOD_NOTES,
        },
        "groups": GROUPS,
        "measure_order": list(MEASURES),
        "cases": cases,
    }
    return doc, input_paths(base)


def input_paths(base: Path) -> list[Path]:
    """Every file a series run reads, plus every file `econ match` read (the record covers both outputs)."""
    wanted = [
        *match.input_files(base),
        base / CEN, base / ACS, base / BRK, base / PEP, base / ZBP, base / DOL, base / SOS,
        base / "registry" / "school-closures.yaml", base / "registry" / "entities" / "town.json",
        base / "derived" / "economics" / "comparisons.yaml",
        *sorted((base / "warehouse" / "tax-rates-history").glob("fy*.yaml")),
        *sorted((base / "warehouse" / "tax-rates").glob("fy*.yaml")),
    ]
    seen: dict[str, Path] = {}
    for p in wanted:
        if p.exists():
            seen.setdefault(provenance._ref(p, base), p)
    return [seen[k] for k in sorted(seen)]


HEADER = """\
# Per-case series, comparison medians, changes and plain-language readings (derived; do not hand-edit).
#
# Written by `uv run econ series` (analysis/economics/src/econ/series.py) for the cases approved in
# derived/economics/comparisons.yaml. Inputs and outputs are pinned in provenance.yaml beside this file.
# Method: docs/economics/series-method.md. A null value always has a gap_reason. Shares are in percent.
"""


def dumps(doc: dict[str, Any]) -> str:
    return HEADER + yaml.safe_dump(doc, sort_keys=False, allow_unicode=True, width=10_000, default_flow_style=None)


def sha256(path: Path) -> str:
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def _stale(base: Path, out: Path, text: str, inputs: list[Path]) -> list[str]:
    problems: list[str] = []
    target = out / "series.yaml"
    if not target.exists() or target.read_text(encoding="utf-8") != text:
        problems.append("series.yaml differs from a fresh build")
    prov = out / "provenance.yaml"
    if not prov.exists():
        return [*problems, "provenance.yaml is missing"]
    deriv = (yaml.safe_load(prov.read_text(encoding="utf-8")) or {}).get("derivation") or {}
    if deriv.get("algorithm") != RECORD_ALGORITHM or deriv.get("algorithm_version") != ALGORITHM_VERSION:
        problems.append("provenance.yaml was not written by this version of `econ series` (run `econ match`, then `econ series`)")
    pins = {i["ref"]: i.get("pin") for i in deriv.get("inputs") or []}
    now = {provenance._ref(p, base): sha256(p) for p in inputs}
    for ref, h in now.items():
        if pins.get(ref) != h:
            problems.append(f"input {ref} is not pinned at its current sha256")
    for ref in pins.keys() - now.keys():
        problems.append(f"provenance pins {ref}, which is no longer an input")
    outs = {o["file"]: o["sha256"] for o in deriv.get("outputs") or []}
    for f in ("series.yaml", "comparisons.yaml"):
        p = out / f
        if p.exists() and outs.get(f) != sha256(p):
            problems.append(f"{f} does not match the hash in provenance.yaml")
    return problems


def run(root: Path | None = None, out_dir: Path | None = None, check: bool = False) -> int:
    """Write derived/economics/series.yaml and provenance.yaml; with `check`, only compare (exit 1 if stale)."""
    base = Path(root) if root is not None else load.repo_root()
    out = Path(out_dir) if out_dir is not None else base / "derived" / "economics"
    doc, inputs = build_document(base)
    text = dumps(doc)
    if check:
        problems = _stale(base, out, text, inputs)
        for p in problems:
            print(f"econ series --check: {p}")
        return 1 if problems else 0
    out.mkdir(parents=True, exist_ok=True)
    target = out / "series.yaml"
    target.write_text(text, encoding="utf-8")
    # comparisons.yaml first: it is the record's `output_file`, as `econ match` wrote it; series.yaml is the second output.
    outputs = [p for p in (out / "comparisons.yaml",) if p.exists()] + [target]
    provenance.write(
        out, inputs, RECORD_ALGORITHM, ALGORITHM_VERSION, outputs, command="series",
        parameters={
            "comparison_towns": {"algorithm": match.ALGORITHM, "algorithm_version": match.ALGORITHM_VERSION,
                                 "run_by": "uv run econ match"},
            "series": {"algorithm": ALGORITHM, "algorithm_version": ALGORITHM_VERSION, "k_min": K_MIN,
                       "first_year": FIRST_YEAR, "act127_fy": ACT127_FY, "cases": [c["town"] for c in doc["cases"]]},
        },
        note=("One record for both files in this directory. comparisons.yaml was written by `uv run econ match`; "
              "series.yaml by `uv run econ series`, which reads comparisons.yaml (pinned under inputs) and must be rerun "
              "after every `econ match`."),
        root=base,
    )
    return 0
