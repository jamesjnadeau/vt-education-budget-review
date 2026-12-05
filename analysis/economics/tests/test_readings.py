"""Plain-language readings: three fixed templates, gated on the margin-of-error rule."""

import pytest

from econ import readings
from econ.readings import Endpoint, Style

COUNT = Style(unit_phrase="people", decimals=0)
BUSINESSES = Style(unit_phrase="businesses", decimals=0)
POINTS = Style(unit_phrase="percentage points", decimals=1)
DOLLARS = Style(unit_phrase="", decimals=0, prefix="$")

CHANGE_1 = (
    "Plymouth gained about 40 people between 2010 and 2018. "
    "The towns that kept their schools lost about 5 over the same years."
)
CANT_TELL = "The change in Plymouth is inside the survey's margin of error, so we can't tell if it really changed."
NOT_ENOUGH = "There are not enough years of data after the closure to compare."


def ep(year, value, moe=None, period_start=None):
    return Endpoint(year=year, value=value, moe=moe, period_start=period_start)


def test_first_template_for_a_count_that_gained_while_the_comparisons_lost():
    r = readings.read("Plymouth", COUNT, survey=False, y0=ep(2010, 600), y1=ep(2018, 640),
                      comparison_changes=[-5, -10, 0, -5, -3])
    assert r.kind == "change" and r.text == CHANGE_1


def test_a_loss_and_a_gain_are_worded_by_sign_each_for_its_own_group():
    r = readings.read("Morgan", COUNT, survey=False, y0=ep(2011, 100), y1=ep(2025, 70),
                      comparison_changes=[4, 6, 8])
    assert r.text == (
        "Morgan lost about 30 people between 2011 and 2025. "
        "The towns that kept their schools gained about 6 over the same years."
    )


def test_comparison_median_is_the_median_of_the_town_changes_not_the_mean():
    r = readings.read("Morgan", COUNT, survey=False, y0=ep(2011, 100), y1=ep(2025, 110),
                      comparison_changes=[0, 1, 100])
    assert "gained about 1 over" in r.text


def test_four_comparison_towns_give_the_mean_of_the_middle_two_and_three_is_the_floor():
    four = readings.read("Morgan", COUNT, survey=False, y0=ep(2011, 100), y1=ep(2025, 110),
                         comparison_changes=[0, 2, 10, 100])
    assert four.kind == "change" and "gained about 6 over" in four.text
    three = readings.read("Morgan", COUNT, survey=False, y0=ep(2011, 100), y1=ep(2025, 110), comparison_changes=[0, 2, 10])
    assert three.kind == "change" and "gained about 2 over" in three.text
    two = readings.read("Morgan", COUNT, survey=False, y0=ep(2011, 100), y1=ep(2025, 110), comparison_changes=[0, 2])
    assert two.kind == "not_enough"


def test_dollar_amounts_carry_a_dollar_sign_and_no_unit_word():
    r = readings.read("Plymouth", DOLLARS, survey=False, y0=ep(2010, 50000), y1=ep(2018, 54250),
                      comparison_changes=[3000, 1000, 2000])
    assert r.text.startswith("Plymouth gained about $4,250 between 2010 and 2018.")
    assert "gained about $2,000 over the same years" in r.text


def test_percentage_points_get_one_decimal_and_never_a_percent_sign():
    r = readings.read("Plymouth", POINTS, survey=False, y0=ep(2010, 18.0), y1=ep(2018, 15.25),
                      comparison_changes=[-1.0, -2.0, -3.0])
    assert "lost about 2.8 percentage points" in r.text
    assert "%" not in r.text


def test_survey_estimates_whose_margins_overlap_get_the_second_template_never_the_first():
    # 50,000 +/- 9,000 and 56,000 +/- 5,000 overlap (6,000 apart, margins add to 14,000).
    r = readings.read("Plymouth", DOLLARS, survey=True, y0=ep(2009, 50000, 9000), y1=ep(2018, 56000, 5000),
                      comparison_changes=[1000, 2000, 3000])
    assert r.kind == "cant_tell" and r.text == CANT_TELL.replace("Plymouth", "Plymouth")
    assert "gained" not in r.text and "lost" not in r.text


def test_survey_estimates_whose_margins_do_not_overlap_get_the_first_template():
    r = readings.read("Plymouth", DOLLARS, survey=True, y0=ep(2009, 40000, 3000), y1=ep(2018, 56000, 5000),
                      comparison_changes=[1000, 2000, 3000])
    assert r.kind == "change" and r.text.startswith("Plymouth gained about $16,000")


def test_margins_that_just_touch_count_as_overlapping():
    r = readings.read("Plymouth", COUNT, survey=True, y0=ep(2009, 100, 10), y1=ep(2018, 120, 10),
                      comparison_changes=[1, 2, 3])
    assert r.kind == "cant_tell"


def test_a_survey_figure_with_no_margin_cannot_support_a_change():
    r = readings.read("Plymouth", POINTS, survey=True, y0=ep(2000, 5.0, None), y1=ep(2018, 9.0, 1.0),
                      comparison_changes=[1, 2, 3])
    assert r.kind == "cant_tell"


def test_a_rough_combined_figure_cannot_support_a_change_either():
    r = readings.read("Granville-Hancock", DOLLARS, survey=True, rough=True, y0=ep(2012, 48158, None),
                      y1=ep(2019, 57391, None), comparison_changes=[1, 2, 3])
    assert r.kind == "cant_tell"
    assert r.text.startswith("The change in Granville-Hancock is inside")


def test_overlapping_five_year_periods_are_not_enough_independent_years():
    # vintage 2012 covers 2008-2012; vintage 2010 ends inside it
    r = readings.read("Plymouth", COUNT, survey=True, y0=ep(2010, 100, 5, period_start=2006),
                      y1=ep(2012, 200, 5, period_start=2008), comparison_changes=[1, 2, 3])
    assert r.kind == "not_enough" and r.text == NOT_ENOUGH


def test_no_year_after_the_closure_gives_the_third_template():
    assert readings.read("Plymouth", COUNT, survey=False, y0=ep(2010, 1), y1=None,
                         comparison_changes=[1, 2, 3]).text == NOT_ENOUGH
    assert readings.read("Plymouth", COUNT, survey=False, y0=None, y1=ep(2018, 1),
                         comparison_changes=[1, 2, 3]).text == NOT_ENOUGH
    assert readings.read("Plymouth", COUNT, survey=False, y0=ep(2010, 1), y1=ep(2010, 1),
                         comparison_changes=[1, 2, 3]).kind == "not_enough"


def test_fewer_than_three_comparison_towns_cannot_make_a_comparison():
    r = readings.read("Plymouth", COUNT, survey=False, y0=ep(2010, 1), y1=ep(2018, 9), comparison_changes=[1, 2])
    assert r.kind == "not_enough"


@pytest.mark.parametrize("value", [0, 1, 3, 5, 67, 1234])
def test_a_business_count_never_produces_a_percent_sign(value):
    r = readings.read("Plymouth", BUSINESSES, survey=False, y0=ep(2010, 3), y1=ep(2018, 3 + value),
                      comparison_changes=[1, 2, 3])
    assert "%" not in r.text and "percent" not in r.text.lower()
    # no change reads "did not change" (no unit word); an amount of 1 reads "1 business"
    assert ("business" in r.text) == (value != 0)


def test_the_percent_sign_is_refused_if_a_style_ever_asks_for_one():
    bad = Style(unit_phrase="%", decimals=0)
    with pytest.raises(ValueError):
        readings.read("Plymouth", bad, survey=False, y0=ep(2010, 1), y1=ep(2018, 9), comparison_changes=[1, 2, 3])


def test_every_text_is_one_of_the_three_templates():
    cases = [
        readings.read("T", COUNT, survey=False, y0=ep(2010, 1), y1=ep(2018, 9), comparison_changes=[1, 2, 3]),
        readings.read("T", COUNT, survey=True, y0=ep(2009, 1, 9), y1=ep(2018, 5, 9), comparison_changes=[1, 2, 3]),
        readings.read("T", COUNT, survey=False, y0=None, y1=None, comparison_changes=[]),
    ]
    assert [c.kind for c in cases] == ["change", "cant_tell", "not_enough"]
    assert cases[0].text.startswith("T gained about 8 people between 2010 and 2018. The towns that kept their schools")
    assert cases[1].text == "The change in T is inside the survey's margin of error, so we can't tell if it really changed."
    assert cases[2].text == NOT_ENOUGH


def test_a_change_of_one_uses_the_singular_unit_word():
    employers = Style(unit_phrase="private employers", decimals=0)
    r = readings.read("Plymouth", employers, survey=False, y0=ep(2009, 10), y1=ep(2017, 9),
                      comparison_changes=[2, 2, 2])
    assert r.text.startswith("Plymouth lost about 1 private employer between 2009 and 2017.")
    assert "private employers between" not in r.text


def test_a_comparison_change_that_rounds_to_zero_is_not_called_a_gain():
    r = readings.read("Plymouth", COUNT, survey=False, y0=ep(2010, 100), y1=ep(2018, 140),
                      comparison_changes=[-0.2, 0.1, 0.3])
    assert "gained about 0" not in r.text and "lost about 0" not in r.text
    assert r.text.endswith("The towns that kept their schools did not change over the same years.")


def test_a_town_change_that_rounds_to_zero_says_it_did_not_change():
    r = readings.read("Plymouth", COUNT, survey=False, y0=ep(2010, 100), y1=ep(2018, 100.2),
                      comparison_changes=[5, 6, 7])
    assert r.text.startswith("Plymouth did not change between 2010 and 2018.")
    assert r.text.endswith("The towns that kept their schools gained about 6 over the same years.")
