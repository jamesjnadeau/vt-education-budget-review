"""User decisions about comparison towns (`data/town-decisions.yaml`).

The matcher ranks the pool by distance and takes the nearest five. A person may
change that for a stated reason (plan Task 11). Decisions are committed in a
decisions file the matcher reads, never made by editing
``derived/economics/comparisons.yaml``, so ``uv run econ match`` reproduces the
approved list and ``--check`` catches a stale one.

There are two kinds, both made by the user:

* ``user_override`` swaps one comparison for one other town in the same pool: the
  replacement becomes a comparison and the replaced town drops to the reserves.
  It does not hide a poor match: the pool checks (more than 3x bigger or smaller
  than the case) are still computed for the replacement and stay in the output.
* ``user_removal`` takes one comparison out. Nothing steps in: the case simply has
  one comparison fewer, and the removed town is not a reserve either. It is
  recorded in the case's ``removed`` list with its reason. A removal is applied
  after the overrides, so it can take out a town an override brought in (the
  override's own swap stays, which keeps the town it replaced out).

Whether enough comparisons are left (``K_MIN``) is checked by the matcher, not here.
"""

from __future__ import annotations

import re
from datetime import date
from pathlib import Path
from typing import Any

import yaml

DECISIONS_FILE = Path(__file__).parent / "data" / "town-decisions.yaml"

SELECTION_OVERRIDE = "user_override"
SELECTION_REMOVAL = "user_removal"
_SLUG = re.compile(r"^town/[a-z0-9]+(-[a-z0-9]+)*$")
_COMMON = {"case", "selection", "entity", "reason", "decided_by", "decided_on"}
_KEYS = {SELECTION_OVERRIDE: _COMMON | {"replaces"}, SELECTION_REMOVAL: _COMMON}


class DecisionError(ValueError):
    """The decisions file is malformed, or a decision does not fit the pool it applies to."""


def _check_date(value: Any, where: str) -> str:
    text = value.isoformat() if isinstance(value, date) else value
    if not isinstance(text, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
        raise DecisionError(f"{where}: decided_on must be a date written YYYY-MM-DD, got {value!r}")
    try:
        date.fromisoformat(text)
    except ValueError as err:
        raise DecisionError(f"{where}: decided_on is not a real date ({text})") from err
    return text


def validate(doc: Any) -> list[dict[str, Any]]:
    """The checked list of decisions in a parsed decisions file. Raises :class:`DecisionError`."""
    if not isinstance(doc, dict) or set(doc) - {"schema_version", "decisions"}:
        raise DecisionError("decisions file: expected only `schema_version` and `decisions` at the top level")
    if doc.get("schema_version") != "1.0":
        raise DecisionError(f"decisions file: schema_version must be \"1.0\", got {doc.get('schema_version')!r}")
    raw = doc.get("decisions")
    if raw is None:
        raw = []
    if not isinstance(raw, list):
        raise DecisionError("decisions file: `decisions` must be a list")

    out: list[dict[str, Any]] = []
    seen_entity: set[tuple[str, str]] = set()
    seen_replaces: set[tuple[str, str]] = set()
    seen_removed: set[tuple[str, str]] = set()
    for i, d in enumerate(raw):
        where = f"decisions[{i}]"
        if not isinstance(d, dict):
            raise DecisionError(f"{where}: expected a mapping")
        kind = d.get("selection")
        if kind not in _KEYS:
            raise DecisionError(
                f"{where}: selection must be {SELECTION_OVERRIDE!r} or {SELECTION_REMOVAL!r}, got {kind!r}"
            )
        keys = _KEYS[kind]
        missing, extra = keys - set(d), set(d) - keys
        if missing or extra:
            raise DecisionError(
                f"{where}: " + "; ".join(
                    p for p in (
                        f"missing {', '.join(sorted(missing))}" if missing else "",
                        f"unknown field {', '.join(sorted(extra))}" if extra else "",
                    ) if p
                )
            )
        for key in (k for k in ("case", "entity", "replaces") if k in keys):
            if not isinstance(d[key], str) or not _SLUG.match(d[key]):
                raise DecisionError(f"{where}: {key} must be a registry town slug like town/ludlow, got {d[key]!r}")
        if d["decided_by"] != "user":
            raise DecisionError(f"{where}: decided_by must be 'user' (only the user changes a pick), got {d['decided_by']!r}")
        if not isinstance(d["reason"], str) or not d["reason"].strip():
            raise DecisionError(f"{where}: reason must say why, in words")
        if kind == SELECTION_OVERRIDE:
            if d["entity"] == d["replaces"]:
                raise DecisionError(f"{where}: {d['entity']} cannot replace itself")
            if d["case"] in (d["entity"], d["replaces"]):
                raise DecisionError(f"{where}: the case town {d['case']} cannot be a comparison")
            if (d["case"], d["entity"]) in seen_entity:
                raise DecisionError(f"{where}: {d['entity']} is brought in twice for {d['case']}")
            if (d["case"], d["replaces"]) in seen_replaces:
                raise DecisionError(f"{where}: {d['replaces']} is replaced twice for {d['case']}")
            seen_entity.add((d["case"], d["entity"]))
            seen_replaces.add((d["case"], d["replaces"]))
        else:
            if d["case"] == d["entity"]:
                raise DecisionError(f"{where}: the case town {d['case']} cannot be a comparison")
            if (d["case"], d["entity"]) in seen_removed:
                raise DecisionError(f"{where}: {d['entity']} is removed twice for {d['case']}")
            seen_removed.add((d["case"], d["entity"]))
        out.append({**d, "decided_on": _check_date(d["decided_on"], where), "reason": d["reason"].strip()})
    return out


def load_decisions(path: Path | None = None) -> list[dict[str, Any]]:
    """Read and check the decisions file (default: ``data/town-decisions.yaml``)."""
    p = Path(path) if path is not None else DECISIONS_FILE
    with p.open("r", encoding="utf-8") as fh:
        return validate(yaml.safe_load(fh))


def select(
    ranked: list[dict[str, Any]], decisions: list[dict[str, Any]], case: str, k: int, reserves: int
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    """Split a case's full distance ranking into comparisons, reserves and removed towns.

    `ranked` is every candidate in the pool, nearest first, each with its distance
    ``rank``. With no decisions the comparisons are the first `k` and the reserves
    the next `reserves`. An override moves `replaces` (which must be a comparison)
    out to the reserves and `entity` (which must be in the pool and not already a
    comparison) in. Then each removal takes `entity` (which must be a comparison by
    now) out of the comparisons: no town takes its place and it is not a reserve; it
    goes to the third list with how it got in (``picked_by``, and ``replaces`` if an
    override brought it in) and the user's reason. Comparisons and reserves stay in
    distance order, and each entry says how it got there (``selection``,
    ``replaces`` / ``displaced_by``, ``reason``).
    """
    comparisons = [dict(c, selection="distance") for c in ranked[:k]]
    reserve = [dict(c, selection="distance") for c in ranked[k : k + reserves]]
    by_entity = {c["entity"]: c for c in ranked}
    mine = [x for x in decisions if x["case"] == case]
    for d in (x for x in mine if x["selection"] == SELECTION_OVERRIDE):
        names = {c["entity"] for c in comparisons}
        if d["replaces"] not in names:
            raise DecisionError(
                f"{case}: the decision to replace {d['replaces']} does not apply: it is not one of the "
                f"{k} nearest towns now ({', '.join(sorted(names))})"
            )
        if d["entity"] in names:
            raise DecisionError(f"{case}: {d['entity']} is already a comparison; nothing to override")
        if d["entity"] not in by_entity:
            raise DecisionError(
                f"{case}: {d['entity']} is not in the pool (it is the case itself, outside the county zone, "
                f"or left out by a pool rule), so it cannot be brought in"
            )
        out = next(c for c in comparisons if c["entity"] == d["replaces"])
        comparisons = [c for c in comparisons if c["entity"] != d["replaces"]]
        comparisons.append(
            dict(
                by_entity[d["entity"]],
                selection=SELECTION_OVERRIDE,
                replaces=d["replaces"],
                reason=d["reason"],
                decided_by=d["decided_by"],
                decided_on=d["decided_on"],
            )
        )
        reserve = [c for c in reserve if c["entity"] != d["entity"]]
        reserve.append(dict(out, displaced_by=d["entity"]))
    removed: list[dict[str, Any]] = []
    for d in (x for x in mine if x["selection"] == SELECTION_REMOVAL):
        gone = next((c for c in comparisons if c["entity"] == d["entity"]), None)
        if gone is None:
            raise DecisionError(
                f"{case}: the decision to remove {d['entity']} does not apply: it is not one of the comparisons now "
                f"({', '.join(sorted(c['entity'] for c in comparisons))})"
            )
        comparisons = [c for c in comparisons if c["entity"] != d["entity"]]
        removed.append(
            {
                "rank": gone["rank"],
                "entity": gone["entity"],
                "distance": gone["distance"],
                "selection": SELECTION_REMOVAL,
                "picked_by": gone["selection"],
                **({"replaces": gone["replaces"]} if gone.get("replaces") else {}),
                "reason": d["reason"],
                "decided_by": d["decided_by"],
                "decided_on": d["decided_on"],
            }
        )
    comparisons.sort(key=lambda c: c["rank"])
    reserve.sort(key=lambda c: c["rank"])
    removed.sort(key=lambda c: c["rank"])
    return comparisons, reserve[:reserves], removed
