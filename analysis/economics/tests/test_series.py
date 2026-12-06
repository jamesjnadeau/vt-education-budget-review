"""Per-case series (plan Task 12). Synthetic towns unless a test says it reads the real warehouse."""

from __future__ import annotations

import functools
import math

import pytest
import yaml

from econ import income, load, series
from econ.series import Cell, Data

# --- small builders -----------------------------------------------------------------


def dec_row(total=100, under5=5, a5_17=15, a18_34=20, a35_64=40, a65plus=20, housing=60, seasonal=10,
            median=None, below=None, universe=None):
    return {"total": total, "under5": under5, "a5_17": a5_17, "a18_34": a18_34, "a35_64": a35_64,
            "a65plus": a65plus, "housing_units": housing, "seasonal_vacant": seasonal,
            "median_hh_income": median, "below_poverty": below, "poverty_universe": universe}


def tax_row(rate=1.5, cla=1.0, egl=1000000.0, base=1.0, nonres=1.4, base_nonres=1.5, source="tax-rates-history",
            gap=None, spend=None, spend_gap=None):
    return {"source": source, "homestead_rate": rate, "nonresidential_rate": nonres, "cla": cla,
            "equalized_grand_list": egl, "statewide_base_rate": base, "statewide_base_nonres_rate": base_nonres,
            "read_by_eye": False, "gap_reason": gap, "spending_per_equalized_pupil": spend,
            "spending_gap_reason": spend_gap}


def case(towns=("town/a",), vote=2009, last_open="2009-10", merger_fy=2019, label=None, status="approved"):
    return {
        "case_id": towns[0], "label": label or towns[0].split("/")[1].title(), "towns": list(towns),
        "closure_vote": {"year": vote}, "last_year_open": last_open,
        "merger": ({"vote": {"year": 2017}, "effective_fy": merger_fy} if merger_fy else None),
        "status": status, "approved_by": "user", "approved_on": "2026-12-05",
    }


def comparison(case_id, entities, flags=None, removed=None):
    comps = []
    for i, e in enumerate(entities, start=1):
        c = {"rank": i, "entity": e, "distance": float(i), "selection": "distance",
             "school_evidence": {"kind": "aoe_enrollment_by_school", "schools": [
                 {"ps_id": f"PS{i}", "name_as_published": e, "placement_basis": "derived/school-municipality"}]}}
        if flags and e in flags:
            c["school_evidence"]["schools"].append(
                {"ps_id": "PS412", "name_as_published": "SHARED", "placement_basis": "user_statement",
                 "verified": False, "source": "user statement", "shared_with": ["town/x", "town/y"]})
        comps.append(c)
    return {
        "case_id": case_id, "comparisons": comps, "removed": removed or [],
        "window": {"first_year": 2009, "last_year": 2018},
        "pool_checks": {"factor": 3, "towns": [
            {"entity": e, "group": "comparison", "within_factor_3_2000": e != "town/big",
             "within_factor_3_2020": e != "town/big", "ratio_2000": 4.0 if e == "town/big" else 1.1,
             "ratio_2020": 3.4 if e == "town/big" else 1.2} for e in entities],
            "warnings": [e for e in entities if e == "town/big"]},
    }


# --- events and window ----------------------------------------------------------------


def test_case_with_no_merger_has_no_merger_events_and_ends_at_the_latest_data_year():
    c = case(towns=("town/morgan",), vote=2012, last_open="2011-12", merger_fy=None)
    events = series.case_events(c)
    kinds = [e["kind"] for e in events]
    assert kinds == ["closure_vote", "last_year_open", "act127"]
    assert not {"merger_vote", "merger_effective"} & set(kinds)
    w = series.case_window(c, events, latest_data_year=2025)
    assert w["town_alone_end"] == 2025 and w["town_alone_last_year"] == 2025
    assert w["before_start"] == 2000 and w["closure"] == 2012 and w["merger_effective"] is None


def test_events_are_dated_in_the_year_each_thing_happened():
    events = series.case_events(case())
    by = {e["kind"]: e for e in events}
    assert by["closure_vote"]["year"] == 2009
    assert by["last_year_open"]["year"] == 2010 and by["last_year_open"]["school_year"] == "2009-10"
    assert by["merger_vote"]["year"] == 2017
    assert by["merger_effective"]["year"] == 2019
    assert by["act127"]["year"] == 2026


def test_merger_vote_before_the_closure_vote_sorts_by_year_and_ends_at_the_merger_effective_year():
    c = case(vote=2018, last_open="2018-19", merger_fy=2020)
    c["merger"]["vote"]["year"] = 2016
    events = series.case_events(c)
    assert [e["kind"] for e in events] == ["merger_vote", "closure_vote", "last_year_open", "merger_effective", "act127"]
    assert [e["year"] for e in events] == sorted(e["year"] for e in events)
    w = series.case_window(c, events, latest_data_year=2025)
    assert w["town_alone_end"] == 2020
    assert w["town_alone_last_year"] == 2019  # the merger takes effect on 1 July 2019 (FY2020)


def test_a_window_never_ends_after_the_latest_data():
    c = case(merger_fy=2030)
    w = series.case_window(c, series.case_events(c), latest_data_year=2025)
    assert w["town_alone_end"] == 2025 and w["town_alone_last_year"] == 2025


# --- which years are compared ----------------------------------------------------------


def cells(values):
    return {y: Cell(v) for y, v in values.items()}


def full(value_by_year):
    return cells(value_by_year)


YEARS = range(2005, 2022)


def test_before_and_after_years_follow_when_each_figure_is_taken():
    # school's last year ends June 2010; merger takes effect 1 July 2018 (FY2019)
    case_cells = full({y: y for y in YEARS})
    comps = [full({y: y for y in YEARS})] * 3
    pick = lambda m: series.endpoint_years(m, case_cells, comps, last_open_end=2010, merger_fy=2019)  # noqa: E731
    assert pick(6) == (2010, 2018)  # fiscal year: ends 30 June
    assert pick(4) == (2010, 2018)  # a census count: 1 April
    assert pick(3) == (2010, 2018)  # business patterns: mid-March
    assert pick(7) == (2009, 2017)  # July 1 estimate: one day after the school year ends
    assert pick(12) == (2009, 2017)  # calendar-year figure: includes months after


def test_with_no_merger_the_after_year_is_the_latest_year_with_data():
    case_cells = full({y: y for y in YEARS})
    comps = [full({y: y for y in YEARS})] * 3
    assert series.endpoint_years(12, case_cells, comps, last_open_end=2012, merger_fy=None) == (2011, 2021)


def test_a_year_needs_the_case_and_at_least_three_comparison_towns():
    case_cells = full({y: 1 for y in YEARS})
    thin = full({y: 1 for y in YEARS if y != 2010})
    comps = [full({y: 1 for y in YEARS}), thin, thin]  # 2010 has only one comparison value
    y0, y1 = series.endpoint_years(6, case_cells, comps, last_open_end=2010, merger_fy=2019)
    assert y0 == 2009
    # a case with a gap in its own line also cannot be compared that year
    case_gap = cells({y: 1 for y in YEARS if y != 2018})
    assert series.endpoint_years(6, case_gap, [full({y: 1 for y in YEARS})] * 3, last_open_end=2010,
                                 merger_fy=2019)[1] == 2017


def test_no_valid_year_gives_none():
    assert series.endpoint_years(6, {}, [{}, {}, {}], last_open_end=2010, merger_fy=2019) == (None, None)


# --- zero versus missing, and gaps that stay gaps ------------------------------------------


def sos_data():
    return Data(
        sos={"town/a": {"entity": {2010: {"formed": 0, "ended": None, "ended_administrative": None},
                                   2012: {"formed": 3, "ended": 1, "ended_administrative": 1}}}},
        sos_cov={"entity": {"formed": (2010, 2012), "ended": (2012, 2012), "basis": "File starts in 2010."},
                 "assumed_name": {"formed": (1979, 2023), "ended": (1989, 2024), "basis": "Names."}},
    )


def test_a_covered_year_with_no_registrations_is_zero_and_a_year_outside_coverage_is_a_gap():
    m = series.MEASURES["sos_formed"]
    out = m.build(sos_data(), ["town/a"], list(range(2008, 2014)))
    assert out[2010].value == 0 and out[2010].gap is None
    assert out[2011].value == 0  # covered, the town has no row that year: nothing was formed
    assert out[2012].value == 3
    assert out[2009].value is None and "2010" in out[2009].gap
    assert out[2013].value is None and out[2013].gap


def test_ended_has_its_own_coverage_and_administrative_endings_are_a_separate_measure():
    d = sos_data()
    ended = series.MEASURES["sos_ended"].build(d, ["town/a"], [2010, 2011, 2012])
    assert ended[2011].value is None and ended[2011].gap  # formed is covered in 2011, ended is not
    assert ended[2012].value == 1
    admin = series.MEASURES["sos_ended_administrative"].build(d, ["town/a"], [2012])
    assert admin[2012].value == 1


def test_assumed_names_never_mix_with_entity_registrations():
    d = sos_data()
    d.sos["town/a"]["assumed_name"] = {2012: {"formed": 40, "ended": 9, "ended_administrative": None}}
    ent = series.MEASURES["sos_formed"].build(d, ["town/a"], [2012])[2012].value
    names = series.MEASURES["sos_assumed_formed"].build(d, ["town/a"], [2012])[2012].value
    assert (ent, names) == (3, 40)


def test_sos_counts_of_a_two_town_case_are_summed():
    d = sos_data()
    d.sos["town/b"] = {"entity": {2012: {"formed": 4, "ended": 2, "ended_administrative": 0}}}
    assert series.MEASURES["sos_formed"].build(d, ["town/a", "town/b"], [2012])[2012].value == 7


def test_zbp_gap_reason_comes_from_the_warehouse_and_years_outside_the_file_are_gaps():
    d = Data(zbp={"town/a": {2010: {"establishments": 7, "gap_reason": None}},
                  "town/b": {2010: {"establishments": None,
                                    "gap_reason": "No ZIP Code is at least 80 percent inside this town."}}})
    m = series.MEASURES["zbp_establishments"]
    a = m.build(d, ["town/a"], [2005, 2010, 2030])
    assert a[2010].value == 7
    assert a[2005].value is None and a[2005].gap and a[2030].gap
    b = m.build(d, ["town/b"], [2010])
    assert b[2010].value is None and b[2010].gap == "No ZIP Code is at least 80 percent inside this town."
    # a two-town case with one town blank is blank, not half a sum
    both = m.build(d, ["town/a", "town/b"], [2010])
    assert both[2010].value is None and "town/b" in both[2010].gap or "B" in both[2010].gap


def test_dol_missing_year_is_a_gap_and_private_is_its_own_measure():
    row = {"establishments": 10, "employment": 100, "total_wages": 1, "private_establishments": 8,
           "private_employment": None, "private_total_wages": None, "gap_reason": None}
    d = Data(dol={"town/a": {2010: row, 2011: row | {"private_employment": 70}}}, dol_missing={"town/a": [2012]})
    jobs = series.MEASURES["dol_employment"].build(d, ["town/a"], [2010, 2012, 2030])
    assert jobs[2010].value == 100
    assert jobs[2012].value is None and jobs[2012].gap and jobs[2030].value is None
    priv = series.MEASURES["dol_employment_private"].build(d, ["town/a"], [2010, 2011])
    assert priv[2010].value is None and priv[2010].gap  # no private-only row that year
    assert priv[2011].value == 70


# --- combined cases (Granville-Hancock) ------------------------------------------------------


def two_towns():
    return Data(
        dec={"town/a": {2000: dec_row(total=100, under5=5, a5_17=15, a18_34=20, a35_64=40, a65plus=20),
                        2010: dec_row(total=90, under5=3, a5_17=7, a18_34=20, a35_64=40, a65plus=20)},
             "town/b": {2000: dec_row(total=300, under5=15, a5_17=45, a18_34=60, a35_64=120, a65plus=60),
                        2010: dec_row(total=310, under5=30, a5_17=90, a18_34=40, a35_64=100, a65plus=50)}},
    )


def test_a_two_town_case_population_is_the_sum():
    out = series.MEASURES["population"].build(two_towns(), ["town/a", "town/b"], [2000, 2010, 2020])
    assert out[2000].value == 400 and out[2010].value == 400
    assert out[2020].value is None and out[2020].gap  # no 2020 row in this fixture: a gap, not 0


def test_a_two_town_share_is_the_sum_of_numerators_over_the_sum_of_denominators():
    out = series.MEASURES["under18_share"].build(two_towns(), ["town/a", "town/b"], [2000, 2010])
    # 2000: (5+15+15+45) / 400 = 20 percent. The mean of the two towns' shares is (20 + 20) / 2 as well, so
    # check 2010 where they differ: (3+7+30+90) / 400 = 32.5; the mean of 11.11 and 38.71 is 24.9.
    assert out[2000].value == pytest.approx(20.0)
    assert out[2010].value == pytest.approx(32.5)
    solo = series.MEASURES["under18_share"].build(two_towns(), ["town/a"], [2010])
    assert solo[2010].value == pytest.approx(100 * 10 / 90)


def acs_cell(est, moe):
    return (est, moe, None)


def acs_two():
    def town(pov, pov_moe, univ, univ_moe, season, season_moe, houses, houses_moe):
        return {2012: {"below_poverty": acs_cell(pov, pov_moe), "poverty_universe": acs_cell(univ, univ_moe),
                       "seasonal_vacant": acs_cell(season, season_moe), "housing_units": acs_cell(houses, houses_moe),
                       "population": acs_cell(univ, univ_moe)}}
    return Data(acs={"town/a": town(20, 12, 100, 20, 30, 10, 200, 30), "town/b": town(40, 16, 300, 40, 50, 12, 250, 40)})


def test_a_two_town_acs_share_uses_summed_counts_and_the_root_of_summed_squares():
    out = series.MEASURES["poverty_rate"].build(acs_two(), ["town/a", "town/b"], [2012])[2012]
    assert out.value == pytest.approx(100 * 60 / 400)
    moe_num, moe_den = math.sqrt(12**2 + 16**2), math.sqrt(20**2 + 40**2)
    assert out.moe == pytest.approx(100 * income.share_margin(60, 400, moe_num, moe_den), abs=1e-3)
    assert out.basis == "acs_5yr" and out.period_start == 2008


def test_an_acs_margin_is_null_if_any_input_margin_is_null():
    d = acs_two()
    d.acs["town/b"][2012]["below_poverty"] = acs_cell(40, None)
    out = series.MEASURES["poverty_rate"].build(d, ["town/a", "town/b"], [2012])[2012]
    assert out.value == pytest.approx(15.0) and out.moe is None


def test_sum_of_acs_counts_has_the_root_of_summed_squares_margin():
    a, b = Cell(10, moe=3), Cell(20, moe=4)
    total = series.sum_cells([{2012: a}, {2012: b}], ["A", "B"])[2012]
    assert total.value == 30 and total.moe == pytest.approx(5)
    assert series.sum_cells([{2012: a}, {2012: Cell(20)}], ["A", "B"])[2012].moe is None


def test_a_suppressed_acs_cell_is_a_gap_with_its_reason_never_a_number():
    d = acs_two()
    d.acs["town/a"][2012]["below_poverty"] = (None, None, "suppressed")
    out = series.MEASURES["poverty_rate"].build(d, ["town/a"], [2012])[2012]
    assert out.value is None and "suppressed" in out.gap


def brackets_data():
    # two towns, 16 brackets each; period 2012 and the 2000 census
    a = [5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 0, 0, 0, 0]
    b = [0, 0, 0, 0, 5, 5, 10, 10, 10, 20, 20, 20, 5, 5, 0, 0]
    bounds = [{"lower": lo, "upper": hi} for lo, hi in zip(
        [0, 10000, 15000, 20000, 25000, 30000, 35000, 40000, 45000, 50000, 60000, 75000, 100000, 125000, 150000, 200000],
        [10000, 15000, 20000, 25000, 30000, 35000, 40000, 45000, 50000, 60000, 75000, 100000, 125000, 150000, 200000, None])]
    return Data(
        brackets={"town/a": {"decennial_2000": a, "acs": {2012: a}}, "town/b": {"decennial_2000": b, "acs": {2012: b}}},
        bounds=bounds,
        acs={"town/a": {2012: {"median_hh_income": acs_cell(50000, 4000)}},
             "town/b": {2012: {"median_hh_income": acs_cell(70000, 6000)}}},
        dec={"town/a": {2000: dec_row(median=41000)}, "town/b": {2000: dec_row(median=52000)}},
    )


def test_a_two_town_median_comes_from_the_summed_brackets_and_is_labelled_rough():
    d = brackets_data()
    out = series.MEASURES["median_income"].build(d, ["town/a", "town/b"], [2000, 2012])
    rows = [income.sum_brackets([d.brackets[t]["acs"][2012] for t in ("town/a", "town/b")])]
    expect = income.median_from_brackets(
        [{"lower": b["lower"], "upper": b["upper"], "households": n} for b, n in zip(d.bounds, rows[0])])
    assert out[2012].value == pytest.approx(expect, abs=0.01)
    assert out[2012].method == "bracket_interpolation" and out[2012].rough is True and out[2012].moe is None
    assert out[2000].method == "bracket_interpolation"  # 2000 uses the 2000 brackets, not the ACS ones


def test_a_single_town_median_is_the_published_one_with_its_margin():
    d = brackets_data()
    out = series.MEASURES["median_income"].build(d, ["town/a"], [2000, 2012])
    assert out[2012].value == 50000 and out[2012].moe == 4000 and out[2012].method is None
    assert out[2000].value == 41000 and out[2000].moe is None and out[2000].basis == "decennial_sample"


def test_brackets_are_never_combined_across_periods():
    d = brackets_data()
    del d.brackets["town/b"]["acs"][2012]  # town b has no 2012 brackets, only 2000
    out = series.MEASURES["median_income"].build(d, ["town/a", "town/b"], [2000, 2012])
    assert out[2012].value is None and out[2012].gap
    assert out[2000].value is not None


def test_gini_has_no_combined_line():
    assert series.MEASURES["gini"].build(acs_two(), ["town/a", "town/b"], [2012]) is None
    assert series.MEASURES["gini"].build(Data(acs={"town/a": {2012: {"gini": (0.4, 0.05, None)}}}),
                                         ["town/a"], [2012])[2012].value == 0.4


def test_spending_per_pupil_has_no_combined_line_because_pupil_counts_are_not_held():
    d = Data(tax={"town/a": {(2010, "tax-rates-history"): tax_row(spend=9000.0)}})
    assert series.MEASURES["spending_per_pupil"].build(d, ["town/a", "town/b"], [2010]) is None
    assert series.MEASURES["spending_per_pupil"].build(d, ["town/a"], [2010])[2010].value == 9000.0


# --- tax: relative index and weighted average -------------------------------------------------


def test_relative_index_is_billed_rate_times_cla_over_the_statewide_base():
    assert series.relative_index(1.6572, 0.9744, 1.0) == pytest.approx(1.6572 * 0.9744)
    assert series.relative_index(1.2474, 1.1874, 0.87) == pytest.approx(1.2474 * 1.1874 / 0.87)
    assert series.relative_index(None, 1.0, 1.0) is None
    assert series.relative_index(1.5, 1.0, None) is None
    assert series.relative_index(1.5, 1.0, 0) is None


def test_weighted_average_weights_by_equalized_grand_list():
    assert series.weighted_average([(1.0, 100.0), (2.0, 300.0)]) == pytest.approx(1.75)
    assert series.weighted_average([(1.0, 100.0), (None, 300.0)]) is None
    assert series.weighted_average([(1.0, 100.0), (2.0, None)]) is None
    assert series.weighted_average([(1.0, 0.0), (2.0, 0.0)]) is None


def tax_data():
    h = "tax-rates-history"
    return Data(tax={
        "town/a": {(2010, h): tax_row(rate=1.2, cla=1.0, egl=100.0, base=0.8),
                   (2012, h): tax_row(rate=1.0, cla=1.1874, egl=100.0, base=0.8),
                   (2014, h): tax_row(rate=None, cla=None, egl=None, base=None, gap="Read three times, no two agree"),
                   (2020, h): tax_row(rate=1.6, cla=0.99, egl=100.0, base=1.0),
                   (2020, "tax-rates"): tax_row(rate=1.6, cla=0.97, egl=None, base=None, source="tax-rates"),
                   (2021, "tax-rates"): tax_row(rate=1.7, cla=0.99, egl=None, base=None, source="tax-rates")},
        "town/b": {(2010, h): tax_row(rate=1.6, cla=1.0, egl=300.0, base=0.8),
                   (2020, h): tax_row(rate=1.5, cla=1.01, egl=300.0, base=1.0),
                   (2020, "tax-rates"): tax_row(rate=1.5, cla=0.95, egl=None, base=None, source="tax-rates")},
    })


def test_homestead_index_is_the_equalized_rate_over_that_years_statewide_base():
    out = series.MEASURES["tax_homestead_rel"].build(tax_data(), ["town/a"], [2010, 2012])
    assert out[2010].value == pytest.approx(1.2 * 1.0 / 0.8, abs=1e-4)
    # a CLA of 118.74 percent is a real printed value: charted as it is, never smoothed
    assert out[2012].value == pytest.approx(1.0 * 1.1874 / 0.8, abs=1e-4)


def test_nonresidential_index_uses_the_nonresidential_base():
    out = series.MEASURES["tax_nonres_rel"].build(tax_data(), ["town/a"], [2010])
    assert out[2010].value == pytest.approx(1.4 * 1.0 / 1.5, abs=1e-4)


def test_a_two_town_tax_index_is_weighted_by_equalized_grand_list():
    out = series.MEASURES["tax_homestead_rel"].build(tax_data(), ["town/a", "town/b"], [2010])[2010]
    a, b = 1.2 / 0.8, 1.6 / 0.8
    assert out.value == pytest.approx((a * 100 + b * 300) / 400, abs=1e-4)
    assert out.method == "weighted_by_equalized_grand_list"


def test_fy2020_takes_the_cla_from_the_tax_departments_rate_listing_not_the_annual_report():
    out = series.MEASURES["tax_homestead_rel"].build(tax_data(), ["town/a"], [2020])[2020]
    assert out.value == pytest.approx(1.6 * 0.97 / 1.0, abs=1e-4)  # not 0.99, the annual report's
    assert out.basis == "rate_listing_cla"
    # the base and the weight still come from the annual report: the listing prints neither
    both = series.MEASURES["tax_homestead_rel"].build(tax_data(), ["town/a", "town/b"], [2020])[2020]
    assert both.value == pytest.approx((1.6 * 0.97 * 100 + 1.5 * 0.95 * 300) / 400, abs=1e-4)


def test_a_year_with_no_printed_rate_stays_a_gap_with_its_reason():
    out = series.MEASURES["tax_homestead_rel"].build(tax_data(), ["town/a"], [2014])[2014]
    assert out.value is None and out.gap == "Read three times, no two agree"


def test_years_after_fy2020_have_no_statewide_base_held_so_the_index_is_a_gap():
    out = series.MEASURES["tax_homestead_rel"].build(tax_data(), ["town/a"], [2021, 2030])
    assert out[2021].value is None and "statewide base" in out[2021].gap
    assert out[2030].value is None and out[2030].gap


def test_a_missing_rate_listing_row_in_fy2020_is_a_gap_not_a_guess():
    d = tax_data()
    del d.tax["town/a"][(2020, "tax-rates")]
    out = series.MEASURES["tax_homestead_rel"].build(d, ["town/a"], [2020])[2020]
    assert out.value is None and "FY2020" in out.gap


# --- whole case ----------------------------------------------------------------------------------


def synthetic_world(n_comps=4, with_moe_overlap=False):
    comps = [f"town/c{i}" for i in range(n_comps)]
    towns = ["town/a", *comps]
    d = Data()
    for t in towns:
        d.dec[t] = {y: dec_row(total=100 + 10 * (y - 2000) // 10 + (5 if t == "town/a" else 0)) for y in (2000, 2010, 2020)}
        d.pep[t] = {y: 100 + y - 2000 for y in range(2000, 2026)}
        d.zbp[t] = {y: {"establishments": 5 + (y % 3), "gap_reason": None} for y in range(1994, 2024)}
        d.dol[t] = {y: {"establishments": 5, "employment": 50 + y - 2000, "total_wages": 1, "private_establishments": 4,
                        "private_employment": 40, "private_total_wages": 1, "gap_reason": None}
                    for y in range(2000, 2026)}
        d.dol_missing[t] = []
        d.sos[t] = {"entity": {y: {"formed": 2, "ended": 1, "ended_administrative": 0} for y in range(1999, 2026)},
                    "assumed_name": {y: {"formed": 3, "ended": 2, "ended_administrative": None} for y in range(1979, 2025)}}
        d.acs[t] = {y: {"population": acs_cell(100, 20), "median_hh_income": acs_cell(50000 + 1000 * (y - 2009) * (3 if t == "town/a" else 1), 15000 if with_moe_overlap else 1000),
                        "poverty_universe": acs_cell(100, 20), "below_poverty": acs_cell(10, 8), "gini": acs_cell(0.4, 0.05),
                        "seasonal_vacant": acs_cell(20, 5), "housing_units": acs_cell(80, 8)} for y in range(2009, 2025)}
        d.tax[t] = {(y, "tax-rates-history"): tax_row(rate=1.0 + 0.02 * (y - 2007) * (2 if t == "town/a" else 1), cla=1.0, spend=9000.0 + 100 * (y - 2007))
                    for y in range(2007, 2021)}
    d.sos_cov = {"entity": {"formed": (1999, 2025), "ended": (2010, 2025), "basis": "x"},
                 "assumed_name": {"formed": (1979, 2023), "ended": (1989, 2024), "basis": "y"}}
    return d, towns[0], comps


def build(d=None, merger_fy=2019, flags=None, **kw):
    d2, a, comps = synthetic_world(**kw)
    d = d or d2
    c = case(merger_fy=merger_fy)
    return series.build_case(c, comparison("town/a", comps, flags=flags), d, {t: t.split("/")[1].title() for t in [a, *comps]})


def test_build_case_has_the_interface_the_plan_names():
    out = build()
    assert out["town"] == "town/a" and out["comparisons"] == ["town/c0", "town/c1", "town/c2", "town/c3"]
    assert [e["kind"] for e in out["events"]][0] == "closure_vote"
    assert set(out["window"]) >= {"before_start", "closure", "town_alone_end", "town_alone_last_year"}
    m = out["measures"]["population"]
    assert m["unit"] == "count" and m["source_keys"]
    assert set(m["lines"]) == {"town/a", "town/c0", "town/c1", "town/c2", "town/c3"}
    assert set(m["lines"]["town/a"][0]) >= {"year", "value", "moe", "gap_reason"}
    assert m["comparison_median"][0].keys() >= {"year", "value", "n"}
    assert isinstance(m["reading"], str)


def test_a_gap_year_stays_null_with_its_gap_reason_in_the_output():
    d, a, comps = synthetic_world()
    del d.zbp[a][2005]
    d.zbp[a][2006] = {"establishments": None, "gap_reason": "No ZIP Code is at least 80 percent inside this town."}
    out = build(d)
    pts = {p["year"]: p for p in out["measures"]["zbp_establishments"]["lines"]["town/a"]}
    assert pts[2005]["value"] is None and pts[2005]["gap_reason"]
    assert pts[2006]["value"] is None and pts[2006]["gap_reason"].startswith("No ZIP Code")
    assert pts[2007]["value"] is not None and pts[2007]["gap_reason"] is None


def test_the_change_compares_the_case_with_the_comparison_median_over_the_same_years():
    out = build()
    m = out["measures"]["pep"]
    ch = m["changes"][0]
    # last school year ends 2010, merger FY2019: a July 1 estimate -> 2009 and 2017
    assert (ch["y0"], ch["y1"]) == (2009, 2017)
    assert ch["case_change"] == pytest.approx(8.0) and ch["comparison_median_change"] == pytest.approx(8.0)
    assert ch["difference"] == pytest.approx(0.0)
    assert ch["comparison_n"] == 4 and ch["kind"] == "change"
    assert m["reading"].startswith("A gained about 8 people between 2009 and 2017.")


def test_difference_is_the_case_change_minus_the_comparison_median_change_and_is_not_called_an_effect():
    out = build()
    ch = out["measures"]["tax_homestead_rel"]["changes"][0]
    assert ch["difference"] == pytest.approx(ch["case_change"] - ch["comparison_median_change"])
    assert ch["difference"] > 0
    text = yaml.safe_dump(out).lower()
    assert "caused" not in text and "effect of" not in text


def test_overlapping_acs_margins_give_the_second_template_never_the_first():
    out = build(with_moe_overlap=True)
    m = out["measures"]["median_income"]
    assert m["changes"][0]["kind"] == "cant_tell"
    assert m["reading"] == "The change in A is inside the survey's margin of error, so we can't tell if it really changed."
    clear = build()["measures"]["median_income"]
    assert clear["changes"][0]["kind"] == "change"


def test_when_no_comparison_is_possible_no_change_numbers_are_given():
    d, a, comps = synthetic_world()
    out = build(d)
    ch = out["measures"]["population"]["changes"][0]
    # decennial counts: before 2010, after the last town-alone year 2018 -> the same census, so nothing to compare
    assert ch["kind"] == "not_enough" and ch["y0"] == ch["y1"] == 2010
    assert ch["case_change"] is None and ch["comparison_median_change"] is None and ch["difference"] is None


def test_no_business_reading_contains_a_percent_sign():
    out = build()
    for mid in ("zbp_establishments", "dol_employment", "dol_establishments", "sos_formed", "sos_ended",
                "sos_ended_administrative", "sos_assumed_formed", "sos_assumed_ended"):
        assert "%" not in out["measures"][mid]["reading"], mid
    assert not any("%" in m["reading"] for m in out["measures"].values())


def test_a_case_with_no_merger_compares_up_to_the_latest_data_year():
    out = build(merger_fy=None)
    assert out["window"]["town_alone_end"] == out["window"]["latest_data_year"] == 2025
    assert out["measures"]["pep"]["changes"][0]["y1"] == 2025
    assert "merger_effective" not in [e["kind"] for e in out["events"]]


def test_comparison_median_needs_three_towns_and_is_the_median():
    d, a, comps = synthetic_world(n_comps=4)
    d.pep["town/c0"][2010] = 1000  # an outlier does not move a median
    out = build(d)
    med = {p["year"]: p for p in out["measures"]["pep"]["comparison_median"]}
    assert med[2010]["value"] == 110 and med[2010]["n"] == 4
    d2, a2, comps2 = synthetic_world(n_comps=4)
    for c in comps2[:2]:
        del d2.pep[c][2011]
    thin = {p["year"]: p for p in build(d2)["measures"]["pep"]["comparison_median"]}
    assert thin[2011]["n"] == 2 and thin[2011]["value"] is None  # two towns are not enough for a median


def test_the_median_of_four_towns_is_the_mean_of_the_middle_two_and_n_says_four():
    d, a, comps = synthetic_world(n_comps=4)
    for c, v in zip(comps, (100, 110, 130, 1000)):
        d.pep[c][2010] = v
    out = build(d)
    med = {p["year"]: p for p in out["measures"]["pep"]["comparison_median"]}
    assert med[2010]["value"] == 120 and med[2010]["n"] == 4
    # three towns with a value is still enough (k_min), two is not
    del d.pep[comps[0]][2010]
    assert {p["year"]: p for p in build(d)["measures"]["pep"]["comparison_median"]}[2010] == {"year": 2010, "value": 130, "n": 3}
    del d.pep[comps[1]][2010]
    assert {p["year"]: p for p in build(d)["measures"]["pep"]["comparison_median"]}[2010] == {"year": 2010, "value": None, "n": 2}


def test_the_comparison_change_of_four_towns_is_the_mean_of_the_middle_two_changes():
    d, a, comps = synthetic_world(n_comps=4)
    for c, bump in zip(comps, (0, 2, 10, 100)):
        for y in range(2012, 2026):
            d.pep[c][y] += bump
    ch = build(d)["measures"]["pep"]["changes"][0]
    # the synthetic towns rise 1 a year, so 2009 to 2017 is +8 before any bump; the bumps start in 2012
    assert ch["comparison_n"] == 4 and ch["comparison_median_change"] == pytest.approx(8 + 6.0)
    assert ch["kind"] == "change"


def test_a_removed_town_is_named_in_the_output_and_is_not_a_line_a_warning_or_a_median_input():
    d, a, comps = synthetic_world(n_comps=4)
    gone = {"entity": "town/c9", "rank": 6, "distance": 1.7, "selection": "user_removal", "picked_by": "distance",
            "reason": "skews the charts", "decided_by": "user", "decided_on": "2026-12-05",
            "pool_check": {"warning": True, "total_2000": 2000, "ratio_2000": 4.0, "within_factor_3_2000": False,
                           "total_2020": 2000, "ratio_2020": 3.4, "within_factor_3_2020": False}}
    out = series.build_case(case(), comparison("town/a", comps, removed=[gone]), d,
                            {t: t.split("/")[1].title() for t in ["town/a", *comps, "town/c9"]})
    assert out["removed"] == [{**gone, "name": "C9"}]
    assert "town/c9" not in out["comparisons"] and "town/c9" not in out["pool_check_warnings"]
    assert "town/c9" not in out["names"] and "town/c9" not in out["measures"]["population"]["lines"]
    assert series.build_case(case(), comparison("town/a", comps), d, {})["removed"] == []


def test_flags_travel_into_the_output_for_an_unverified_school_and_a_pool_warning():
    d, a, comps = synthetic_world()
    comps = ["town/c0", "town/c1", "town/big", "town/c3"]
    for e in ("town/big",):
        d.pep[e] = d.pep["town/c2"]
        d.dec[e] = d.dec["town/c2"]
        d.zbp[e] = d.zbp["town/c2"]
        d.dol[e] = d.dol["town/c2"]
        d.dol_missing[e] = []
        d.sos[e] = d.sos["town/c2"]
        d.acs[e] = d.acs["town/c2"]
        d.tax[e] = d.tax["town/c2"]
    out = series.build_case(case(), comparison("town/a", comps, flags={"town/c1"}), d,
                            {t: t.split("/")[1].title() for t in ["town/a", *comps]})
    details = {c["entity"]: c for c in out["comparison_details"]}
    ev = details["town/c1"]["school_evidence"]
    assert ev["status"] == "user_statement_unverified" and ev["unverified_schools"][0]["ps_id"] == "PS412"
    assert details["town/c0"]["school_evidence"]["status"] == "documented"
    assert details["town/big"]["pool_check"]["warning"] is True and details["town/c0"]["pool_check"]["warning"] is False
    assert out["pool_check_warnings"] == ["town/big"]
    assert any("C1" in n and "user statement" in n for n in out["measures"]["population"]["notes"])


def test_a_combined_case_gives_each_town_its_own_line_for_tax_and_gini_and_no_combined_gini():
    d, a, comps = synthetic_world()
    d.dec["town/a2"], d.pep["town/a2"], d.zbp["town/a2"] = d.dec["town/a"], d.pep["town/a"], d.zbp["town/a"]
    d.dol["town/a2"], d.dol_missing["town/a2"], d.sos["town/a2"] = d.dol["town/a"], [], d.sos["town/a"]
    d.acs["town/a2"], d.tax["town/a2"] = d.acs["town/a"], d.tax["town/a"]
    c = case(towns=("town/a", "town/a2"), label="A-Two")
    out = series.build_case(c, comparison("town/a", comps), d, {"town/a": "A", "town/a2": "A2", **{x: x for x in comps}})
    g = out["measures"]["gini"]
    assert g["case_line"] is None and set(g["parts"]) == {"town/a", "town/a2"}
    assert len(g["changes"]) == 2 and {x["subject"] for x in g["changes"]} == {"town/a", "town/a2"}
    t = out["measures"]["tax_homestead_rel"]
    assert t["case_line"] == "town/a" and set(t["parts"]) == {"town/a", "town/a2"}
    assert out["measures"]["population"]["parts"] == {}
    pop = out["measures"]["population"]["lines"]["town/a"]
    assert [p["value"] for p in pop if p["year"] == 2000] == [2 * 105]
    assert out["label"] == "A-Two" and out["towns"] == ["town/a", "town/a2"]


# --- the real warehouse ----------------------------------------------------------------------------


@functools.lru_cache(maxsize=1)
def real():
    doc, inputs = series.build_document()
    return doc, inputs


def test_the_real_document_has_the_three_approved_cases_only():
    doc, _ = real()
    assert [c["town"] for c in doc["cases"]] == ["town/plymouth", "town/morgan", "town/granville"]
    assert [c["label"] for c in doc["cases"]] == ["Plymouth", "Morgan", "Granville-Hancock"]
    assert all(c["status"] == "approved" for c in doc["cases"])
    assert doc["measure_order"] == list(series.MEASURES)


def test_every_measure_exists_for_every_case_and_no_case_has_a_removed_town_in_a_line_or_a_warning():
    doc, _ = real()
    for c in doc["cases"]:
        assert list(c["measures"]) == list(series.MEASURES)
    ply = doc["cases"][0]
    assert ply["comparisons"] == ["town/grafton", "town/windham", "town/cavendish", "town/rochester"]
    assert ply["pool_check_warnings"] == []  # Ludlow was the only size warning among Plymouth's comparisons
    gone = {c["town"]: [r["entity"] for r in c["removed"]] for c in doc["cases"]}
    assert gone == {"town/plymouth": ["town/ludlow"], "town/morgan": [], "town/granville": ["town/bethel"]}
    for c in doc["cases"]:
        out = {r["entity"] for r in c["removed"]}
        assert not out & set(c["comparisons"]) and not out & set(c["names"])
        for m in c["measures"].values():
            assert not out & set(m["lines"])
            assert m["has_values"]["comparison_towns"] <= len(c["comparisons"])
            assert all(p["n"] <= len(c["comparisons"]) for p in m["comparison_median"])
            assert all(ch["comparison_n"] <= len(c["comparisons"]) for ch in m["changes"])


def test_the_real_removed_towns_carry_their_reason_and_the_pool_check_they_had():
    doc, _ = real()
    (ludlow,) = doc["cases"][0]["removed"]
    assert (ludlow["name"], ludlow["selection"], ludlow["decided_by"], ludlow["decided_on"]) == (
        "Ludlow", "user_removal", "user", "2026-12-05")
    assert ludlow["reason"] == "The user asked for this town to be removed because it skews the charts too much."
    assert ludlow["pool_check"]["warning"] is True and ludlow["replaces"] == "town/londonderry"
    (bethel,) = doc["cases"][2]["removed"]
    assert bethel["name"] == "Bethel" and bethel["picked_by"] == "distance" and bethel["pool_check"]["warning"] is False
    assert [c["comparisons"] for c in doc["cases"][1:]][0] == [
        "town/sutton", "town/walden", "town/irasburg", "town/waterville", "town/franklin"]  # Morgan: unchanged, five
    assert doc["cases"][2]["comparisons"] == ["town/tinmouth", "town/whiting", "town/stockbridge", "town/middletown-springs"]


def test_whiting_is_flagged_as_an_unverified_user_statement():
    doc, _ = real()
    gh = doc["cases"][2]
    whiting = [d for d in gh["comparison_details"] if d["entity"] == "town/whiting"][0]
    assert whiting["school_evidence"]["status"] == "user_statement_unverified"
    assert any("Whiting" in n for n in gh["measures"]["population"]["notes"])
    assert gh["window"]["town_alone_last_year"] == 2018  # Whiting's flagged year (2018) is the last window year


def test_granville_hancock_combined_medians_are_the_published_values():
    doc, _ = real()
    gh = doc["cases"][2]["measures"]["median_income"]
    pts = {p["year"]: p for p in gh["lines"]["town/granville"]}
    for year, published in {2000: 32794, 2012: 48158, 2019: 57391, 2024: 71061}.items():
        assert round(pts[year]["value"]) == published, year
        assert pts[year]["method"] == "bracket_interpolation" and pts[year]["rough"] is True
        assert pts[year]["moe"] is None


def test_granville_hancock_population_is_the_sum_of_the_two_towns():
    doc, _ = real()
    pop = {p["year"]: p["value"] for p in doc["cases"][2]["measures"]["population"]["lines"]["town/granville"]}
    dec = load.decennial()
    for y in (2000, 2010, 2020):
        want = int(dec.filter((dec["entity"].is_in(["town/granville", "town/hancock"])) & (dec["year"] == y))["total"].sum())
        assert pop[y] == want


def test_plymouth_fy2012_cla_is_charted_as_printed_not_smoothed():
    doc, _ = real()
    pts = {p["year"]: p for p in doc["cases"][0]["measures"]["tax_homestead_rel"]["lines"]["town/plymouth"]}
    assert pts[2012]["value"] == pytest.approx(1.2474 * 1.1874 / 0.87, abs=1e-3)


def test_a_sentence_that_is_the_same_for_each_town_of_a_combined_case_is_said_once():
    doc, _ = real()
    gini = doc["cases"][2]["measures"]["gini"]
    assert [c["kind"] for c in gini["changes"]] == ["not_enough", "not_enough"]
    assert gini["reading"] == "There are not enough years of data after the closure to compare."


def test_walden_fy2014_is_a_labelled_gap():
    doc, _ = real()
    pts = {p["year"]: p for p in doc["cases"][1]["measures"]["tax_homestead_rel"]["lines"]["town/walden"]}
    assert pts[2014]["value"] is None and pts[2014]["gap_reason"]


def test_no_reading_in_the_real_document_has_a_percent_sign_and_each_is_one_of_three_templates():
    doc, _ = real()
    for c in doc["cases"]:
        for mid, m in c["measures"].items():
            for ch in m["changes"]:
                assert "%" not in ch["reading"]
                assert ch["kind"] in ("change", "cant_tell", "not_enough")
            assert isinstance(m["reading"], str) and "%" not in m["reading"]


def test_the_document_is_deterministic():
    doc, _ = real()
    again, _ = series.build_document()
    assert series.dumps(doc) == series.dumps(again)


def test_run_writes_then_check_passes_then_fails_after_a_hand_edit(tmp_path):
    import shutil

    root = load.repo_root()
    out = tmp_path / "economics"
    out.mkdir()
    shutil.copy(root / "derived" / "economics" / "comparisons.yaml", out / "comparisons.yaml")
    assert series.run(root, out) == 0
    assert (out / "series.yaml").exists() and (out / "provenance.yaml").exists()
    assert series.run(root, out, check=True) == 0
    prov = yaml.safe_load((out / "provenance.yaml").read_text())["derivation"]
    assert prov["run_by"] == "uv run econ series" and prov["algorithm"] == "economics/comparison-towns+series"
    # one record for both files; comparisons.yaml stays the first output, as `econ match` wrote it
    assert prov["output_file"] == "comparisons.yaml"
    assert [o["file"] for o in prov["outputs"]] == ["comparisons.yaml", "series.yaml"]
    assert prov["parameters"]["comparison_towns"]["run_by"] == "uv run econ match"
    refs = {i["ref"]: i for i in prov["inputs"]}
    assert "warehouse/census/decennial-town.yaml" in refs and "registry/school-closures.yaml" in refs
    assert "warehouse/tax-rates/fy2020.yaml" in refs and "warehouse/tax-rates-history/fy2020.yaml" in refs
    assert any(r.endswith("town-decisions.yaml") for r in refs)  # the match inputs are pinned too
    assert "analysis/economics/src/econ/data/school-placements.yaml" in refs
    assert all(len(i["pin"]) == 64 for i in prov["inputs"])
    (out / "series.yaml").write_text((out / "series.yaml").read_text() + "\n# edited\n")
    assert series.run(root, out, check=True) == 1


def test_check_fails_when_an_input_pin_is_stale(tmp_path):
    import shutil

    root = load.repo_root()
    out = tmp_path / "economics"
    out.mkdir()
    shutil.copy(root / "derived" / "economics" / "comparisons.yaml", out / "comparisons.yaml")
    series.run(root, out)
    p = out / "provenance.yaml"
    doc = yaml.safe_load(p.read_text())
    doc["derivation"]["inputs"][0]["pin"] = "0" * 64
    p.write_text(yaml.safe_dump(doc, sort_keys=False))
    assert series.run(root, out, check=True) == 1
