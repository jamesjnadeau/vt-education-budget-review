"""Plain-language readings for each series: three fixed sentence templates, and nothing else.

Plan Task 12. A reading is chosen by rule, never written by hand, so the wording cannot
drift into advocacy. The three templates (fill-ins in braces):

1. ``{town} {gained|lost} about {x} {unit} between {y0} and {y1}. The towns that kept their
   schools {gained|lost} about {m} over the same years.``
2. ``The change in {town} is inside the survey's margin of error, so we can't tell if it
   really changed.``
3. ``There are not enough years of data after the closure to compare.``

Wording variants of template 1: a unit word is singular for an amount of exactly 1, and a change
that rounds to zero is written "did not change" instead of "gained about 0".

Rules that pick between them (:func:`read`):

* No usable year before, no usable year after, an "after" year that is not later than the
  "before" year, or fewer than ``K_MIN`` comparison towns with both years: template 3.
* A survey figure (ACS, or the 2000 long-form sample): two ACS five-year periods that
  overlap (the "after" period starts on or before the "before" year) are not independent
  readings, so template 3. A figure with no margin of error, or a rough combined figure that
  has none (a median interpolated from summed brackets), cannot support a claim, so
  template 2. Margins that overlap or just touch: template 2. Only margins that do not
  overlap give template 1.
* Everything else: template 1.

Counts are written as whole numbers. Shares are written as percentage points, with the
words "percentage points" and never a percent sign: a change in a share is not a percent of
a percent, and a business count is never turned into a percent at all.
"""

from __future__ import annotations

import statistics
from dataclasses import dataclass

K_MIN = 3

TEMPLATE_CHANGE = (
    "{town} {verb} about {amount} between {y0} and {y1}. "
    "The towns that kept their schools {comparison_verb} about {comparison_amount} over the same years."
)
TEMPLATE_CANT_TELL = (
    "The change in {town} is inside the survey's margin of error, so we can't tell if it really changed."
)
TEMPLATE_NOT_ENOUGH = "There are not enough years of data after the closure to compare."

CHANGE = "change"
CANT_TELL = "cant_tell"
NOT_ENOUGH = "not_enough"


@dataclass(frozen=True)
class Style:
    """How a measure's change is written: the unit words, decimals and a prefix such as ``$``."""

    unit_phrase: str
    decimals: int = 0
    prefix: str = ""


@dataclass(frozen=True)
class Endpoint:
    """One end of a comparison: a year, its value, its margin of error (None if it has none)."""

    year: int
    value: float
    moe: float | None = None
    period_start: int | None = None  # first year of an ACS five-year period


@dataclass(frozen=True)
class Reading:
    kind: str  # change | cant_tell | not_enough
    text: str


SINGULAR = {
    "people": "person",
    "businesses": "business",
    "employers": "employer",
    "private employers": "private employer",
    "jobs": "job",
    "private jobs": "private job",
    "new registrations a year": "new registration a year",
    "registrations ending a year": "registration ending a year",
    "state-ended registrations a year": "state-ended registration a year",
    "new trade names a year": "new trade name a year",
    "trade names ending a year": "trade name ending a year",
}


def _rounds_to_zero(x: float, style: Style) -> bool:
    return round(abs(x), style.decimals) == 0


def _amount(x: float, style: Style, with_unit: bool = True) -> str:
    """The size of a change. The unit words are said once, on the town's own change."""
    text = f"{style.prefix}{abs(x):,.{style.decimals}f}"
    if not (with_unit and style.unit_phrase):
        return text
    unit = style.unit_phrase
    if text == "1":  # one person, one job: the unit word is singular
        unit = SINGULAR.get(unit, unit)
    return f"{text} {unit}"


def _verb(x: float) -> str:
    return "lost" if x < 0 else "gained"


def margins_overlap(v0: float, moe0: float, v1: float, moe1: float) -> bool:
    """True when [v0 +/- moe0] and [v1 +/- moe1] share a point (touching counts as sharing)."""
    return abs(v1 - v0) <= moe0 + moe1


def comparison_median(changes: list[float]) -> float:
    return statistics.median(changes)


def read(
    town: str,
    style: Style,
    *,
    survey: bool,
    y0: Endpoint | None,
    y1: Endpoint | None,
    comparison_changes: list[float],
    rough: bool = False,
) -> Reading:
    """Pick and fill one of the three templates. See the module docstring for the rules."""
    if style.unit_phrase == "%" or "%" in style.prefix:
        raise ValueError("a reading never uses a percent sign")

    def done(kind: str, text: str) -> Reading:
        if "%" in text:  # belt and braces: no template, style or town name may bring one in
            raise ValueError(f"a reading never contains a percent sign: {text!r}")
        return Reading(kind, text)

    not_enough = done(NOT_ENOUGH, TEMPLATE_NOT_ENOUGH)
    if y0 is None or y1 is None or y1.year <= y0.year or len(comparison_changes) < K_MIN:
        return not_enough

    if survey:
        if y1.period_start is not None and y1.period_start <= y0.year:
            return not_enough  # the two five-year periods share years
        cant_tell = done(CANT_TELL, TEMPLATE_CANT_TELL.format(town=town))
        if rough or y0.moe is None or y1.moe is None:
            return cant_tell
        if margins_overlap(y0.value, y0.moe, y1.value, y1.moe):
            return cant_tell

    change = y1.value - y0.value
    median = comparison_median(comparison_changes)
    if _rounds_to_zero(change, style) or _rounds_to_zero(median, style):
        # "gained about 0" is not a plain sentence: say there was no change at that size.
        first = (
            f"{town} did not change between {y0.year} and {y1.year}."
            if _rounds_to_zero(change, style)
            else f"{town} {_verb(change)} about {_amount(change, style)} between {y0.year} and {y1.year}."
        )
        second = (
            "The towns that kept their schools did not change over the same years."
            if _rounds_to_zero(median, style)
            else f"The towns that kept their schools {_verb(median)} about "
            f"{_amount(median, style, with_unit=False)} over the same years."
        )
        return done(CHANGE, f"{first} {second}")
    return done(
        CHANGE,
        TEMPLATE_CHANGE.format(
            town=town,
            verb=_verb(change),
            amount=_amount(change, style),
            y0=y0.year,
            y1=y1.year,
            comparison_verb=_verb(median),
            comparison_amount=_amount(median, style, with_unit=False),
        ),
    )
