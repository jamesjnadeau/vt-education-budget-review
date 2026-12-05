"""Median household income from summed income brackets, and margins of error for sums and shares.

A port of ``tools/src/census/income-median.ts`` (the TypeScript is the reference; the test
reproduces its published Granville-Hancock values). A median cannot be summed or averaged
across towns: the combined median is the 50th-percentile household of the pooled
households, found from the SUMMED income brackets by linear interpolation inside the
bracket that holds it. Bracket bounds are continuous ("$10,000 to $14,999" is 10,000 up to
15,000). It is an approximation (households are assumed to spread evenly inside a bracket),
so every combined median carries ``method: bracket_interpolation`` and ``rough: true`` and
has no margin of error. Combine brackets only within one period: 2000 SF3 is in 1999
dollars, each ACS vintage in its own year's dollars.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any


def sum_brackets(rows: Sequence[Sequence[float]]) -> list[float]:
    """Add the brackets of several towns, bracket by bracket. All rows must be the same length."""
    if not rows:
        return []
    width = len(rows[0])
    if any(len(r) != width for r in rows):
        raise ValueError("income bracket rows have different lengths; they cannot be added")
    return [sum(r[i] for r in rows) for i in range(width)]


def median_from_brackets(brackets: Sequence[Mapping[str, Any]]) -> float | None:
    """Median household income from ``{lower, upper | None, households}`` brackets, or None.

    None when there are no households, or when the 50th-percentile household is in the
    open-ended top bracket (there is no upper bound to interpolate to). The first bracket
    whose running total reaches half the households holds the median, so a median that lands
    exactly on a seam is that seam.
    """
    ordered = sorted(brackets, key=lambda b: b["lower"])
    for b in ordered:
        n = b["households"]
        if n is None or not math.isfinite(n) or n < 0:
            raise ValueError(f"bracket starting at {b['lower']} has {n!r} households; a count is needed")
    total = sum(b["households"] for b in ordered)
    if total <= 0:
        return None
    half = total / 2
    before = 0.0
    for b in ordered:
        n = b["households"]
        if n > 0 and before + n >= half:
            if b["upper"] is None:
                return None
            return b["lower"] + ((half - before) / n) * (b["upper"] - b["lower"])
        before += n
    return None


def sum_margins(moes: Sequence[float | None]) -> float | None:
    """Margin of error of a SUM of ACS estimates: the root of the summed squares.

    None if any margin is None (one unknown margin makes the sum's margin unknown) or if
    there are no margins.
    """
    if not moes or any(m is None for m in moes):
        return None
    return math.sqrt(sum(m * m for m in moes))  # type: ignore[operator]


def share_margin(num: float, den: float, moe_num: float | None, moe_den: float | None) -> float | None:
    """Margin of error of a share ``num / den`` where num is part of den (Census handbook formula).

    ``(1/den) * sqrt(moe_num^2 - p^2 * moe_den^2)``; when that root is of a negative number the
    ratio formula ``(1/den) * sqrt(moe_num^2 + p^2 * moe_den^2)`` is used instead. None when
    either margin is unknown or the denominator is zero.
    """
    if moe_num is None or moe_den is None or not den:
        return None
    p = num / den
    inner = moe_num**2 - p**2 * moe_den**2
    if inner < 0:
        inner = moe_num**2 + p**2 * moe_den**2
    return math.sqrt(inner) / den
