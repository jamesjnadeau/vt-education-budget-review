"""The user's overrides file: what it must say, and how a decision changes a ranking."""

import copy
from pathlib import Path

import pytest
import yaml

from econ import decisions as d

GOOD = {
    "case": "town/plymouth",
    "selection": "user_override",
    "entity": "town/ludlow",
    "replaces": "town/londonderry",
    "reason": "wanted the ski-town boom",
    "decided_by": "user",
    "decided_on": "2026-12-05",
}


def doc(*decisions):
    return {"schema_version": "1.0", "decisions": list(decisions)}


def test_a_complete_decision_is_accepted_and_an_empty_file_too():
    assert d.validate(doc(GOOD)) == [GOOD]
    assert d.validate(doc()) == []
    assert d.validate({"schema_version": "1.0", "decisions": None}) == []


def test_an_unquoted_yaml_date_is_read_as_a_date_string():
    parsed = yaml.safe_load("schema_version: '1.0'\ndecisions:\n  - " + "\n    ".join(
        f"{k}: {v}" for k, v in GOOD.items() if k != 'decided_on') + "\n    decided_on: 2026-12-05\n")
    assert d.validate(parsed)[0]["decided_on"] == "2026-12-05"


@pytest.mark.parametrize(
    "change, message",
    [
        ({"selection": "nearest"}, "selection"),
        ({"decided_by": "agent"}, "decided_by"),
        ({"reason": "  "}, "reason"),
        ({"entity": "ludlow"}, "town slug"),
        ({"replaces": "town/Londonderry"}, "town slug"),
        ({"case": "plymouth"}, "town slug"),
        ({"entity": "town/londonderry"}, "cannot replace itself"),
        ({"entity": "town/plymouth"}, "case town"),
        ({"decided_on": "5 Dec 2026"}, "YYYY-MM-DD"),
        ({"decided_on": "2026-13-45"}, "real date"),
    ],
)
def test_a_bad_decision_is_refused(change, message):
    with pytest.raises(d.DecisionError, match=message):
        d.validate(doc({**GOOD, **change}))


def test_missing_and_unknown_fields_are_refused():
    short = {k: v for k, v in GOOD.items() if k != "reason"}
    with pytest.raises(d.DecisionError, match="missing reason"):
        d.validate(doc(short))
    with pytest.raises(d.DecisionError, match="unknown field nickname"):
        d.validate(doc({**GOOD, "nickname": "x"}))


def test_top_level_shape_and_version_are_checked():
    with pytest.raises(d.DecisionError, match="schema_version"):
        d.validate({"schema_version": "2.0", "decisions": []})
    with pytest.raises(d.DecisionError, match="top level"):
        d.validate({"schema_version": "1.0", "decisions": [], "extra": 1})
    with pytest.raises(d.DecisionError, match="must be a list"):
        d.validate({"schema_version": "1.0", "decisions": {"a": 1}})
    with pytest.raises(d.DecisionError, match="top level"):
        d.validate([])


def test_the_same_town_cannot_be_brought_in_or_replaced_twice_for_one_case():
    with pytest.raises(d.DecisionError, match="brought in twice"):
        d.validate(doc(GOOD, {**GOOD, "replaces": "town/rochester"}))
    with pytest.raises(d.DecisionError, match="replaced twice"):
        d.validate(doc(GOOD, {**GOOD, "entity": "town/woodstock"}))
    # the same swap in a different case is fine
    assert len(d.validate(doc(GOOD, {**GOOD, "case": "town/morgan"}))) == 2


def test_the_committed_decisions_file_is_valid_and_is_the_ludlow_swap():
    real = Path(d.__file__).parent / "data" / "town-decisions.yaml"
    got = d.load_decisions(real)
    assert [(x["case"], x["entity"], x["replaces"], x["decided_by"], x["decided_on"]) for x in got] == [
        ("town/plymouth", "town/ludlow", "town/londonderry", "user", "2026-12-05")
    ]
    assert "ski" in got[0]["reason"]


# --- select ---------------------------------------------------------------------


def ranking(n=10):
    return [{"entity": f"town/t{i}", "distance": i / 10, "rank": i} for i in range(1, n + 1)]


def test_without_decisions_it_is_the_nearest_five_then_five_reserves():
    picked, held = d.select(ranking(), [], "town/c", k=5, reserves=5)
    assert [c["entity"] for c in picked] == [f"town/t{i}" for i in range(1, 6)]
    assert [c["entity"] for c in held] == [f"town/t{i}" for i in range(6, 11)]
    assert {c["selection"] for c in picked + held} == {"distance"}


def test_an_override_swaps_a_reserve_into_the_comparisons_and_keeps_both_in_distance_order():
    decision = {**GOOD, "case": "town/c", "entity": "town/t7", "replaces": "town/t4"}
    picked, held = d.select(ranking(), [decision], "town/c", k=5, reserves=5)
    assert [c["entity"] for c in picked] == ["town/t1", "town/t2", "town/t3", "town/t5", "town/t7"]
    assert [c["entity"] for c in held] == ["town/t4", "town/t6", "town/t8", "town/t9", "town/t10"]
    new = picked[-1]
    assert new["selection"] == "user_override" and new["replaces"] == "town/t4"
    assert new["reason"] == GOOD["reason"] and new["decided_by"] == "user" and new["decided_on"] == "2026-12-05"
    assert new["rank"] == 7 and new["distance"] == 0.7  # keeps its own place in the distance ranking
    old = held[0]
    assert old["selection"] == "distance" and old["displaced_by"] == "town/t7"
    assert len(picked) == 5 and len(held) == 5


def test_an_override_from_beyond_the_reserves_pushes_the_farthest_reserve_out():
    decision = {**GOOD, "case": "town/c", "entity": "town/t12", "replaces": "town/t1"}
    picked, held = d.select(ranking(12), [decision], "town/c", k=5, reserves=5)
    assert "town/t12" in [c["entity"] for c in picked]
    assert [c["entity"] for c in held] == ["town/t1", "town/t6", "town/t7", "town/t8", "town/t9"]


def test_a_decision_for_another_case_is_ignored():
    picked, held = d.select(ranking(), [{**GOOD, "case": "town/other"}], "town/c", k=5, reserves=5)
    assert [c["entity"] for c in picked] == [f"town/t{i}" for i in range(1, 6)]


def test_a_decision_that_does_not_fit_the_ranking_is_an_error_not_a_silent_skip():
    base = {**GOOD, "case": "town/c"}
    with pytest.raises(d.DecisionError, match="not one of the 5 nearest"):
        d.select(ranking(), [{**base, "entity": "town/t7", "replaces": "town/t8"}], "town/c", 5, 5)
    with pytest.raises(d.DecisionError, match="already a comparison"):
        d.select(ranking(), [{**base, "entity": "town/t2", "replaces": "town/t1"}], "town/c", 5, 5)
    with pytest.raises(d.DecisionError, match="not in the pool"):
        d.select(ranking(), [{**base, "entity": "town/nowhere", "replaces": "town/t1"}], "town/c", 5, 5)


def test_select_does_not_change_its_input():
    r = ranking()
    before = copy.deepcopy(r)
    d.select(r, [{**GOOD, "case": "town/c", "entity": "town/t7", "replaces": "town/t4"}], "town/c", 5, 5)
    assert r == before
