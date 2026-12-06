"""Median from summed income brackets (a port of tools/src/census/income-median.ts) and margins."""

import functools
import math

import pytest

from econ import income, load

BOUNDS = [
    {"lower": 0, "upper": 10000}, {"lower": 10000, "upper": 15000}, {"lower": 15000, "upper": 20000},
    {"lower": 20000, "upper": 25000}, {"lower": 25000, "upper": 30000}, {"lower": 30000, "upper": 35000},
    {"lower": 35000, "upper": 40000}, {"lower": 40000, "upper": 45000}, {"lower": 45000, "upper": 50000},
    {"lower": 50000, "upper": 60000}, {"lower": 60000, "upper": 75000}, {"lower": 75000, "upper": 100000},
    {"lower": 100000, "upper": 125000}, {"lower": 125000, "upper": 150000}, {"lower": 150000, "upper": 200000},
    {"lower": 200000, "upper": None},
]


def over(counts):
    return [{"lower": b["lower"], "upper": b["upper"], "households": c} for b, c in zip(BOUNDS, counts)]


def test_textbook_grouped_data_median():
    # marks 0-10:4, 10-20:8, 20-30:10, 30-40:12, 40-50:6 -> 20 + (20 - 12) / 10 * 10 = 28
    m = income.median_from_brackets([
        {"lower": 0, "upper": 10, "households": 4}, {"lower": 10, "upper": 20, "households": 8},
        {"lower": 20, "upper": 30, "households": 10}, {"lower": 30, "upper": 40, "households": 12},
        {"lower": 40, "upper": 50, "households": 6},
    ])
    assert m == pytest.approx(28)


def test_a_median_on_a_seam_is_the_seam():
    assert income.median_from_brackets([
        {"lower": 0, "upper": 10, "households": 50}, {"lower": 10, "upper": 20, "households": 50},
    ]) == 10
    assert income.median_from_brackets([
        {"lower": 0, "upper": 10, "households": 50}, {"lower": 10, "upper": 20, "households": 0},
        {"lower": 20, "upper": 30, "households": 50},
    ]) == 10


def test_no_households_or_open_top_bracket_gives_none_never_a_number():
    assert income.median_from_brackets([]) is None
    assert income.median_from_brackets(over([0] * 16)) is None
    counts = [0] * 16
    counts[0], counts[15] = 10, 90
    assert income.median_from_brackets(over(counts)) is None


def test_median_below_an_occupied_top_bracket():
    counts = [0] * 16
    counts[8], counts[15] = 60, 40
    assert income.median_from_brackets(over(counts)) == pytest.approx(45000 + 50 / 60 * 5000)


def test_order_does_not_matter():
    counts = [3, 5, 9, 14, 20, 22, 18, 11, 8, 6, 5, 4, 3, 2, 1, 1]
    assert income.median_from_brackets(list(reversed(over(counts)))) == income.median_from_brackets(over(counts))


def test_a_negative_or_missing_count_is_an_error():
    with pytest.raises(ValueError):
        income.median_from_brackets([{"lower": 0, "upper": 10, "households": -1}])


def test_sum_brackets_adds_each_bracket_across_towns():
    assert income.sum_brackets([[1, 2, 3], [10, 20, 30]]) == [11, 22, 33]
    with pytest.raises(ValueError):
        income.sum_brackets([[1, 2], [1, 2, 3]])


# --- margins ---------------------------------------------------------------------


def test_margin_of_a_sum_is_the_root_of_the_summed_squares():
    assert income.sum_margins([3, 4]) == pytest.approx(5)
    assert income.sum_margins([31, 53]) == pytest.approx(math.sqrt(31**2 + 53**2))


def test_margin_of_a_sum_is_unknown_if_any_input_is_unknown():
    assert income.sum_margins([3, None]) is None
    assert income.sum_margins([]) is None


def test_margin_of_a_share_uses_the_census_proportion_formula():
    # 25 of 100 people, margins 10 and 20: (1/100) * sqrt(10^2 - 0.25^2 * 20^2) = 0.0866...
    assert income.share_margin(25, 100, 10, 20) == pytest.approx(math.sqrt(100 - 0.0625 * 400) / 100)


def test_margin_of_a_share_falls_back_to_the_ratio_formula_when_the_root_is_negative():
    # numerator margin tiny, denominator margin big: the proportion radicand is negative
    num, den, mn, md = 90, 100, 1, 50
    p = num / den
    assert mn**2 - p**2 * md**2 < 0
    assert income.share_margin(num, den, mn, md) == pytest.approx(math.sqrt(mn**2 + p**2 * md**2) / den)


def test_margin_of_a_share_is_unknown_without_both_margins_or_with_no_denominator():
    assert income.share_margin(5, 10, None, 3) is None
    assert income.share_margin(5, 10, 3, None) is None
    assert income.share_margin(5, 0, 3, 3) is None


# --- the published combined medians (docs/economics/income-brackets.md) ------------


@functools.lru_cache(maxsize=1)
def real_brackets():
    return load.income_brackets()


def combined(period_pick):
    data = real_brackets()
    parts = [period_pick(data["towns"][e]) for e in ("town/granville", "town/hancock")]
    return income.median_from_brackets(
        [{"lower": b["lower"], "upper": b["upper"], "households": n}
         for b, n in zip(data["bounds"], income.sum_brackets(parts))]
    )


@pytest.mark.parametrize("year,published", [(2012, 48158), (2019, 57391), (2024, 71061)])
def test_granville_hancock_combined_acs_medians_reproduce_the_published_values(year, published):
    assert round(combined(lambda t: t["acs"][year])) == published


def test_granville_hancock_combined_2000_median_reproduces_the_published_value():
    assert round(combined(lambda t: t["decennial_2000"])) == 32794
