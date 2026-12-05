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


REMOVAL = {
    "case": "town/plymouth",
    "selection": "user_removal",
    "entity": "town/ludlow",
    "reason": "The user asked for this town to be removed because it skews the charts too much.",
    "decided_by": "user",
    "decided_on": "2026-12-05",
}


def doc(*decisions):
    return {"schema_version": "1.0", "decisions": list(decisions)}


def test_a_complete_decision_is_accepted_and_an_empty_file_too():
    assert d.validate(doc(GOOD)) == [GOOD]
    assert d.validate(doc()) == []
    assert d.validate({"schema_version": "1.0", "decisions": None}) == []


def test_a_removal_is_accepted_and_has_no_replaces():
    assert d.validate(doc(REMOVAL)) == [REMOVAL]
    with pytest.raises(d.DecisionError, match="unknown field replaces"):
        d.validate(doc({**REMOVAL, "replaces": "town/londonderry"}))
    with pytest.raises(d.DecisionError, match="missing reason"):
        d.validate(doc({k: v for k, v in REMOVAL.items() if k != "reason"}))


@pytest.mark.parametrize(
    "change, message",
    [
        ({"selection": "nearest"}, "selection"),
        ({"decided_by": "agent"}, "decided_by"),
        ({"reason": ""}, "reason"),
        ({"entity": "ludlow"}, "town slug"),
        ({"case": "plymouth"}, "town slug"),
        ({"entity": "town/plymouth"}, "case town"),
        ({"decided_on": "5 Dec 2026"}, "YYYY-MM-DD"),
        ({"decided_on": "2026-02-30"}, "real date"),
    ],
)
def test_a_bad_removal_is_refused(change, message):
    with pytest.raises(d.DecisionError, match=message):
        d.validate(doc({**REMOVAL, **change}))


def test_the_same_town_cannot_be_removed_twice_for_one_case_but_can_be_in_another():
    with pytest.raises(d.DecisionError, match="removed twice"):
        d.validate(doc(REMOVAL, dict(REMOVAL)))
    assert len(d.validate(doc(REMOVAL, {**REMOVAL, "case": "town/granville"}))) == 2
    # a town brought in by an override may be removed again: both are kept, in order
    assert len(d.validate(doc(GOOD, REMOVAL))) == 2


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


def test_the_committed_decisions_file_is_valid_and_removes_ludlow_and_bethel():
    real = Path(d.__file__).parent / "data" / "town-decisions.yaml"
    got = d.load_decisions(real)
    assert [(x["case"], x["selection"], x["entity"], x.get("replaces"), x["decided_by"], x["decided_on"]) for x in got] == [
        ("town/plymouth", "user_override", "town/ludlow", "town/londonderry", "user", "2026-12-05"),
        ("town/plymouth", "user_removal", "town/ludlow", None, "user", "2026-12-05"),
        ("town/granville", "user_removal", "town/bethel", None, "user", "2026-12-05"),
    ]
    reason = "The user asked for this town to be removed because it skews the charts too much."
    assert [x["reason"] for x in got if x["selection"] == "user_removal"] == [reason, reason]


# --- select ---------------------------------------------------------------------


def ranking(n=10):
    return [{"entity": f"town/t{i}", "distance": i / 10, "rank": i} for i in range(1, n + 1)]


def test_without_decisions_it_is_the_nearest_five_then_five_reserves():
    picked, held, gone = d.select(ranking(), [], "town/c", k=5, reserves=5)
    assert [c["entity"] for c in picked] == [f"town/t{i}" for i in range(1, 6)]
    assert [c["entity"] for c in held] == [f"town/t{i}" for i in range(6, 11)]
    assert {c["selection"] for c in picked + held} == {"distance"}


def test_an_override_swaps_a_reserve_into_the_comparisons_and_keeps_both_in_distance_order():
    decision = {**GOOD, "case": "town/c", "entity": "town/t7", "replaces": "town/t4"}
    picked, held, gone = d.select(ranking(), [decision], "town/c", k=5, reserves=5)
    assert [c["entity"] for c in picked] == ["town/t1", "town/t2", "town/t3", "town/t5", "town/t7"]
    assert [c["entity"] for c in held] == ["town/t4", "town/t6", "town/t8", "town/t9", "town/t10"]
    new = picked[-1]
    assert new["selection"] == "user_override" and new["replaces"] == "town/t4"
    assert new["reason"] == GOOD["reason"] and new["decided_by"] == "user" and new["decided_on"] == "2026-12-05"
    assert new["rank"] == 7 and new["distance"] == 0.7  # keeps its own place in the distance ranking
    old = held[0]
    assert old["selection"] == "distance" and old["displaced_by"] == "town/t7"
    assert len(picked) == 5 and len(held) == 5 and gone == []


def test_an_override_from_beyond_the_reserves_pushes_the_farthest_reserve_out():
    decision = {**GOOD, "case": "town/c", "entity": "town/t12", "replaces": "town/t1"}
    picked, held, gone = d.select(ranking(12), [decision], "town/c", k=5, reserves=5)
    assert "town/t12" in [c["entity"] for c in picked]
    assert [c["entity"] for c in held] == ["town/t1", "town/t6", "town/t7", "town/t8", "town/t9"]


def test_a_decision_for_another_case_is_ignored():
    picked, held, gone = d.select(ranking(), [{**GOOD, "case": "town/other"}], "town/c", k=5, reserves=5)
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


# --- removals -------------------------------------------------------------------


def removal(entity, case="town/c"):
    return {**REMOVAL, "case": case, "entity": entity}


def test_a_removal_drops_the_town_without_a_backfill_and_without_a_reserve_entry():
    picked, held, gone = d.select(ranking(), [removal("town/t2")], "town/c", k=5, reserves=5)
    assert [c["entity"] for c in picked] == ["town/t1", "town/t3", "town/t4", "town/t5"]  # t6 does not step in
    assert [c["entity"] for c in held] == [f"town/t{i}" for i in range(6, 11)]  # and t2 is not a reserve
    assert [(c["entity"], c["rank"], c["distance"], c["selection"]) for c in gone] == [("town/t2", 2, 0.2, "user_removal")]
    assert gone[0]["reason"] == REMOVAL["reason"] and gone[0]["decided_by"] == "user" and gone[0]["decided_on"] == "2026-12-05"
    assert gone[0]["picked_by"] == "distance" and "replaces" not in gone[0]


def test_removing_a_town_an_override_brought_in_keeps_the_swapped_out_town_out():
    swap = {**GOOD, "case": "town/c", "entity": "town/t7", "replaces": "town/t4"}
    picked, held, gone = d.select(ranking(), [swap, removal("town/t7")], "town/c", k=5, reserves=5)
    assert [c["entity"] for c in picked] == ["town/t1", "town/t2", "town/t3", "town/t5"]
    assert "town/t7" not in [c["entity"] for c in held]
    assert next(c for c in held if c["entity"] == "town/t4")["displaced_by"] == "town/t7"
    assert gone[0]["entity"] == "town/t7" and gone[0]["picked_by"] == "user_override" and gone[0]["replaces"] == "town/t4"


def test_two_removals_in_one_case_leave_three():
    picked, _, gone = d.select(ranking(), [removal("town/t1"), removal("town/t5")], "town/c", 5, 5)
    assert [c["entity"] for c in picked] == ["town/t2", "town/t3", "town/t4"]
    assert [c["entity"] for c in gone] == ["town/t1", "town/t5"]


def test_a_removal_for_another_case_is_ignored():
    picked, _, gone = d.select(ranking(), [removal("town/t2", case="town/other")], "town/c", 5, 5)
    assert len(picked) == 5 and gone == []


def test_a_removal_of_a_town_that_is_not_a_comparison_is_an_error_not_a_silent_skip():
    with pytest.raises(d.DecisionError, match="not one of the comparisons"):
        d.select(ranking(), [removal("town/t7")], "town/c", 5, 5)  # a reserve
    with pytest.raises(d.DecisionError, match="not one of the comparisons"):
        d.select(ranking(), [removal("town/nowhere")], "town/c", 5, 5)
