import math
import random

import polars as pl
import pytest
import yaml

from econ import load, match as m
from world import town, write_world

Z = ["z_" + f for f in m.FEATURES]


def pool_of(rows: dict[str, tuple[float, float, float, float]]) -> pl.DataFrame:
    """A pool frame from {entity: (z1, z2, z3, z4)}; raw columns are filler."""
    return pl.DataFrame(
        [
            {"entity": e, **dict(zip(Z, z)), "total": 100, "under18_share": 0.2, "age65plus_share": 0.1,
             "median_hh_income": 40000}
            for e, z in rows.items()
        ],
        schema={"entity": pl.Utf8, **{c: pl.Float64 for c in Z}, "total": pl.Int64, "under18_share": pl.Float64,
                "age65plus_share": pl.Float64, "median_hh_income": pl.Int64},
    )


# --- match ---------------------------------------------------------------------


def test_identical_features_give_distance_zero_and_rank_first():
    pool = pool_of({
        "town/case": (0.5, -1.0, 0.2, 1.1),
        "town/twin": (0.5, -1.0, 0.2, 1.1),
        "town/near": (0.6, -1.0, 0.2, 1.1),
        "town/far": (3.0, 2.0, -2.0, 0.0),
    })
    out = m.match("town/case", pool)
    assert [c["entity"] for c in out] == ["town/twin", "town/near", "town/far"]
    assert out[0]["distance"] == 0.0
    assert out[1]["distance"] == pytest.approx(0.1)


def test_distance_is_euclidean_in_z_space():
    pool = pool_of({"town/case": (0, 0, 0, 0), "town/a": (3, 4, 0, 0), "town/b": (1, 1, 1, 1), "town/c": (0, 0, 0, 5)})
    out = {c["entity"]: c["distance"] for c in m.match("town/case", pool)}
    assert out == pytest.approx({"town/a": 5.0, "town/b": 2.0, "town/c": 5.0})


def test_case_is_never_its_own_comparison():
    pool = pool_of({"town/case": (0, 0, 0, 0), "town/a": (1, 0, 0, 0), "town/b": (2, 0, 0, 0), "town/c": (3, 0, 0, 0)})
    assert "town/case" not in [c["entity"] for c in m.match("town/case", pool)]


def test_ties_break_by_entity_slug_whatever_the_input_order():
    base = {"town/case": (0, 0, 0, 0), "town/zed": (1, 0, 0, 0), "town/abe": (0, 1, 0, 0), "town/mid": (0, 0, 1, 0),
            "town/nan": (0, 0, 0, 1)}
    expected = ["town/abe", "town/mid", "town/nan", "town/zed"]
    keys = list(base)
    for seed in range(5):
        random.Random(seed).shuffle(keys)
        out = m.match("town/case", pool_of({k: base[k] for k in keys}), k=4)
        assert [c["entity"] for c in out] == expected


def test_output_is_deterministic():
    pool = pool_of({"town/case": (0, 0, 0, 0), **{f"town/t{i}": (i * 0.1, 0.3, -0.2, i) for i in range(9)}})
    assert m.match("town/case", pool) == m.match("town/case", pool.sample(fraction=1.0, shuffle=True, seed=3))


def test_returns_at_most_k_nearest():
    pool = pool_of({"town/case": (0, 0, 0, 0), **{f"town/t{i}": (i, 0, 0, 0) for i in range(1, 9)}})
    out = m.match("town/case", pool, k=5)
    assert [c["entity"] for c in out] == [f"town/t{i}" for i in range(1, 6)]
    assert len(m.match("town/case", pool, k=10)) == 8


def test_fewer_than_k_min_candidates_raises():
    pool = pool_of({"town/case": (0, 0, 0, 0), "town/a": (1, 0, 0, 0), "town/b": (2, 0, 0, 0)})
    with pytest.raises(m.InsufficientComparisons):
        m.match("town/case", pool)
    # exactly k_min is enough; k_min is adjustable
    ok = pool_of({"town/case": (0, 0, 0, 0), "town/a": (1, 0, 0, 0), "town/b": (2, 0, 0, 0), "town/c": (3, 0, 0, 0)})
    assert len(m.match("town/case", ok)) == 3
    with pytest.raises(m.InsufficientComparisons):
        m.match("town/case", ok, k_min=4)


def test_comparison_carries_features_and_a_null_school_evidence():
    pool = pool_of({"town/case": (0, 0, 0, 0), "town/a": (1, 0, 0, 0), "town/b": (2, 0, 0, 0), "town/c": (3, 0, 0, 0)})
    c = m.match("town/case", pool)[0]
    assert c["school_evidence"] is None
    assert c["features"] == {"total": 100, "under18_share": 0.2, "age65plus_share": 0.1, "median_hh_income": 40000}
    assert c["z"] == {"log_total": 1.0, "under18_share": 0.0, "age65plus_share": 0.0, "log_median_hh_income": 0.0}


def test_case_missing_from_pool_is_an_error():
    with pytest.raises(ValueError):
        m.match("town/case", pool_of({"town/a": (0, 0, 0, 0)}))


# --- features ------------------------------------------------------------------


def dec_frame(rows):
    """rows: (entity, geoid, total, under18, age65, income, housing, seasonal)."""
    return pl.DataFrame(
        [
            {"entity": e, "year": 2000, "geoid": g, "total": t, "under5": 0, "a5_17": u, "a18_34": 0,
             "a35_64": t - u - o, "a65plus": o, "housing_units": h, "seasonal_vacant": s,
             "median_hh_income": inc, "below_poverty": 1, "poverty_universe": t}
            for e, g, t, u, o, inc, h, s in rows
        ],
        schema=load._DECENNIAL_SCHEMA,
    )


def test_features_are_logs_and_shares_of_the_2000_census():
    dec = dec_frame([("town/a", "5002700001", 400, 80, 40, 50000, 200, 20)])
    row = m.town_table(dec).row(0, named=True)
    assert row["log_total"] == pytest.approx(math.log(400))
    assert row["under18_share"] == pytest.approx(0.2)
    assert row["age65plus_share"] == pytest.approx(0.1)
    assert row["log_median_hh_income"] == pytest.approx(math.log(50000))
    assert row["county"] == "Windsor"


def test_a_town_without_a_2000_income_has_no_features():
    dec = dec_frame([("town/a", "5002700001", 400, 80, 40, None, 200, 20), ("town/b", "5002700002", 100, 20, 10, 30000, 50, 5)])
    assert m.town_table(dec)["entity"].to_list() == ["town/b"]


def test_multi_town_case_features_come_from_sums():
    dec = dec_frame([
        ("town/g", "5000100001", 300, 60, 30, 30000, 218, 81),   # households proxy 137
        ("town/h", "5000100002", 360, 40, 90, 50000, 300, 100),  # households proxy 200
    ])
    table = m.town_table(dec)
    row = m.combine(["town/g", "town/h"], table, case_id="town/g")
    assert row["entity"] == "town/g"
    assert row["total"] == 660
    assert row["under18_share"] == pytest.approx((60 + 40) / 660)   # sum of numerators over sum of denominators
    assert row["age65plus_share"] == pytest.approx((30 + 90) / 660)
    assert row["under18_share"] != pytest.approx((60 / 300 + 40 / 360) / 2)  # not the mean of the two shares
    w1, w2 = 218 - 81, 300 - 100
    income = (30000 * w1 + 50000 * w2) / (w1 + w2)
    assert row["median_hh_income"] == pytest.approx(income)
    assert row["log_total"] == pytest.approx(math.log(660))
    assert row["log_median_hh_income"] == pytest.approx(math.log(income))
    assert "household-weighted" in row["income_method"]


def test_single_town_case_keeps_its_own_median():
    dec = dec_frame([("town/g", "5000100001", 300, 60, 30, 30000, 218, 81)])
    row = m.combine(["town/g"], m.town_table(dec), case_id="town/g")
    assert row["median_hh_income"] == 30000 and row["income_method"] == "census_2000_sf3_median"


def test_combining_a_town_with_no_features_is_an_error():
    dec = dec_frame([("town/g", "5000100001", 300, 60, 30, 30000, 218, 81)])
    with pytest.raises(ValueError, match="town/h"):
        m.combine(["town/g", "town/h"], m.town_table(dec), case_id="town/g")


def test_zscore_uses_every_town_and_standardizes_them():
    dec = dec_frame([(f"town/t{i}", f"50027{i:05d}", 100 + 50 * i, 20 + i, 10 + i, 30000 + 4000 * i, 100, 10) for i in range(8)])
    table = m.town_table(dec)
    params = m.fit_zscore(table)
    z = m.with_z(table, params)
    for f in m.FEATURES:
        col = z["z_" + f]
        assert col.mean() == pytest.approx(0, abs=1e-9)
        assert col.std(ddof=0) == pytest.approx(1)
    assert params["n"] == 8


def test_county_adjacency_is_symmetric_and_has_fourteen_counties():
    adj = m.county_adjacency()
    assert len(adj) == 14 and set(adj) == set(load_counties())
    for a, bs in adj.items():
        for b in bs:
            assert a in adj[b], f"{a}-{b} is not symmetric"
        assert a not in bs
    assert m.zone_counties(["Windsor"]) == {"Windsor", "Addison", "Bennington", "Orange", "Rutland", "Windham"}


def load_counties():
    return ["Addison", "Bennington", "Caledonia", "Chittenden", "Essex", "Franklin", "Grand Isle", "Lamoille",
            "Orange", "Orleans", "Rutland", "Washington", "Windham", "Windsor"]


def test_county_comes_from_the_geoid():
    assert m.county_of("5002756050") == "Windsor"
    assert m.county_of("5001900001") == "Orleans"
    assert m.county_of("3400100001") is None and m.county_of("bad") is None


# --- windows and school evidence --------------------------------------------------


def test_window_runs_from_the_closure_vote_to_the_year_before_the_merger():
    case = {"closure_vote": {"year": 2009}, "merger": {"effective_fy": 2019}}
    assert m.case_window(case, latest_year=2026) == (2009, 2018)
    assert m.case_window({"closure_vote": {"year": 2012}, "merger": None}, latest_year=2026) == (2012, 2026)


def enroll(rows):
    return pl.DataFrame([(*r, r[3]) for r in rows], schema={"year": pl.Int64, "ps_id": pl.Utf8, "name": pl.Utf8,
                                                           "elementary": pl.Int64, "total": pl.Int64}, orient="row")


def schools_frame(rows):
    return pl.DataFrame([(*r, "derived/school-municipality" if r[5] else None) for r in rows],
                        schema={"ps_id": pl.Utf8, "school": pl.Utf8, "name": pl.Utf8, "grade_span_class": pl.Utf8,
                                "effective_to": pl.Utf8, "municipality": pl.Utf8, "placement_basis": pl.Utf8},
                        orient="row")


def test_school_status_per_year_confirmed_possible_or_none():
    enr = enroll([(2010, "PS1", "A ELEMENTARY", 10), (2011, "PS1", "A ELEMENTARY", 0), (2012, "PS1", "A ELEMENTARY", 9),
                  (2010, "PS2", "BEE VILLAGE SCHOOL", 5), (2011, "PS2", "BEE VILLAGE SCHOOL", 5)])
    schools = schools_frame([("PS1", "school/a", "A Elementary", "elementary", None, "town/a"),
                             ("PS2", "school/bee", "Bee Village", "elementary", None, None)])
    names = {"A": "town/a", "BEE": "town/bee"}
    st = m.school_status(enr, schools, names, [2010, 2011, 2012])
    assert st["town/a"] == {2010: "confirmed", 2011: "none", 2012: "confirmed"}
    # a school the geocoder never placed can only be tied to its town by name: "possible", never "confirmed"
    assert st["town/bee"] == {2010: "possible", 2011: "possible", 2012: "none"}
    assert "town/zzz" not in st


def test_school_status_leaves_years_with_no_enrollment_file_out():
    enr = enroll([(2010, "PS1", "A ELEMENTARY", 10)])
    schools = schools_frame([("PS1", "school/a", "A", "elementary", None, "town/a")])
    st = m.school_status(enr, schools, {"A": "town/a"}, [2003, 2010])
    assert st["town/a"] == {2010: "confirmed"}  # 2003 predates the file: not "none", simply unknown


# --- the whole run ---------------------------------------------------------------

BASE = dict(total=500, under18=100, age65=80, income=40000)


def world(tmp_path, **kw):
    towns = [
        town("town/plym", "windsor", **BASE),
        town("town/gran", "addison", total=300, under18=60, age65=30, income=30000, housing=218, seasonal=81),
        town("town/hanc", "addison", total=360, under18=40, age65=90, income=50000, housing=300, seasonal=100),
        town("town/mog", "windsor", **BASE),
        # in the Windsor/Addison zone and kept a school all the way through
        town("town/c1", "windsor", total=500, under18=100, age65=80, income=40000),   # twin of plymouth
        town("town/c2", "windsor", total=520, under18=104, age65=82, income=41000),
        town("town/c3", "windsor", total=480, under18=96, age65=78, income=39000),
        town("town/c4", "addison", total=550, under18=110, age65=85, income=42000),
        town("town/c5", "addison", total=450, under18=90, age65=75, income=38000),
        town("town/c6", "windsor", total=600, under18=118, age65=90, income=43000),
        town("town/c7", "windsor", total=700, under18=140, age65=100, income=45000),
        town("town/c8", "addison", total=400, under18=80, age65=70, income=36000),
        town("town/far", "essex", **BASE),                                  # identical, wrong county
        town("town/recent", "windsor", **BASE),                              # closed in 2024: recent_closures
        town("town/noschool", "windsor", **BASE),                            # no school at all
        town("town/lost", "windsor", **BASE),                                # school gone from 2013
        town("town/guess", "addison", **BASE),                               # school the geocoder did not place
    ]
    return write_world(
        tmp_path,
        towns,
        [
            dict(town="town/plym", vote=2009, last_open="2008-09", merger_fy=2019),
            dict(town="town/gran", joined_with=["town/hanc"], label="Granville-Hancock", vote=2009,
                 last_open="2008-09", merger_fy=2019),
            dict(town="town/mog", vote=2012, last_open="2011-12"),
        ],
        recent=["town/recent"],
        school_years={"town/lost": range(2004, 2013)},
        unmapped_school_towns={"town/guess": "GUESS VILLAGE SCHOOL"},
        no_school={"town/noschool"},
        **kw,
    )


def case_of(doc, case_id):
    return next(c for c in doc["cases"] if c["case_id"] == case_id)


def test_document_lists_every_registry_case_with_label(tmp_path):
    doc, inputs = m.build_document(world(tmp_path))
    assert [c["case_id"] for c in doc["cases"]] == ["town/plym", "town/gran", "town/mog"]
    assert case_of(doc, "town/gran")["label"] == "Granville-Hancock"
    assert case_of(doc, "town/gran")["towns"] == ["town/gran", "town/hanc"]
    assert case_of(doc, "town/plym")["window"] == {"first_year": 2009, "last_year": 2018}
    assert case_of(doc, "town/mog")["window"] == {"first_year": 2012, "last_year": 2020}  # latest year in the file
    assert all(p.exists() for p in inputs)


def test_closure_towns_of_any_kind_are_never_comparisons(tmp_path):
    doc, _ = m.build_document(world(tmp_path))
    banned = {"town/plym", "town/gran", "town/hanc", "town/mog", "town/recent"}
    for case in doc["cases"]:
        picked = {c["entity"] for c in case["comparisons"] + case["reserves"]}
        assert not picked & banned, case["case_id"]
        reasons = {e["entity"]: e["reason"] for e in case["pool_exclusions"]}
        assert reasons["town/recent"].startswith("recent closure")
    # a case's joined town and other cases' towns are closure towns too
    why = {e["entity"]: e["reason"] for e in case_of(doc, "town/plym")["pool_exclusions"]}
    assert why["town/hanc"] == "closure case (Granville-Hancock)"
    assert why["town/mog"] == "closure case (Mog)"
    assert "town/plym" not in why  # the case's own town is not an "exclusion", it is the case


def test_pool_is_the_case_county_and_its_neighbours(tmp_path):
    doc, _ = m.build_document(world(tmp_path))
    for case in doc["cases"]:  # town/far is Essex County: not next to Windsor or Addison
        assert "town/far" not in {c["entity"] for c in case["comparisons"] + case["reserves"]}
    plym = case_of(doc, "town/plym")
    assert plym["pool_counties"] == ["Addison", "Bennington", "Orange", "Rutland", "Windham", "Windsor"]


def test_towns_that_lost_their_school_in_the_window_are_left_out_with_a_reason(tmp_path):
    doc, _ = m.build_document(world(tmp_path))
    plym = case_of(doc, "town/plym")
    why = {e["entity"]: e["reason"] for e in plym["pool_exclusions"]}
    assert "no elementary enrollment" in why["town/noschool"]
    assert "2013" in why["town/lost"] and "2018" in why["town/lost"]
    assert "town/lost" not in {c["entity"] for c in plym["comparisons"] + plym["reserves"]}


def test_closest_town_first_and_evidence_filled_only_where_every_year_is_confirmed(tmp_path):
    doc, _ = m.build_document(world(tmp_path))
    plym = case_of(doc, "town/plym")
    first = plym["comparisons"][0]
    assert first["entity"] == "town/c1" and first["distance"] == 0.0 and first["rank"] == 1
    ev = first["school_evidence"]
    assert ev["kind"] == "aoe_enrollment_by_school"
    assert sorted(ev["elementary_enrollment"]) == list(range(2009, 2019))
    assert ev["schools"][0]["building_municipality"] == "town/c1"
    # a town whose school the geocoder file does not place stays in the pool, but with no evidence
    guess = next(c for c in plym["comparisons"] + plym["reserves"] if c["entity"] == "town/guess")
    assert guess["school_evidence"] is None and "matched by name only" in guess["school_evidence_note"]


def test_a_town_plan_placement_turns_a_name_match_into_evidence(tmp_path):
    import yaml as _yaml

    root = world(tmp_path)
    placements = tmp_path / "placements.yaml"
    placements.write_text(_yaml.safe_dump({"schema_version": "1.0", "placements": [{
        "ps_id": "PS017", "school_name_in_aoe_file": "GUESS VILLAGE SCHOOL", "municipality": "town/guess",
        "basis": "town_plan",
        "documents": [{"title": "Guess Town Plan", "url": "https://example.org/g.pdf", "page": "4",
                       "statement": "The school is in Guess.", "retrieved": "2026-12-05", "sha256": "0" * 64}],
    }]}))
    doc, inputs = m.build_document(root, placements_file=placements)
    guess = next(c for c in case_of(doc, "town/plym")["comparisons"] + case_of(doc, "town/plym")["reserves"]
                 if c["entity"] == "town/guess")
    ev = guess["school_evidence"]
    assert ev is not None and guess["school_evidence_note"] is None
    assert ev["schools"][0]["placement_basis"] == "town_plan"
    assert ev["schools"][0]["documents"][0]["url"] == "https://example.org/g.pdf"
    assert sorted(ev["elementary_enrollment"]) == list(range(2009, 2019))
    assert placements in inputs


def test_a_placement_never_overrides_the_geocoder():
    schools = schools_frame([("PS1", "school/a", "A", "elementary", None, "town/a"),
                             ("PS2", "school/b", "B", "elementary", None, None)])
    placed = m.apply_placements(schools, [
        {"ps_id": "PS1", "municipality": "town/zzz", "basis": "town_plan"},
        {"ps_id": "PS2", "municipality": "town/b", "basis": "town_plan"},
        {"ps_id": "PS9", "municipality": "town/c", "basis": "town_plan", "school_name_in_aoe_file": "C"},
    ]).sort("ps_id")
    assert placed["municipality"].to_list() == ["town/a", "town/b", "town/c"]
    assert placed["placement_basis"].to_list() == ["derived/school-municipality", "town_plan", "town_plan"]


def test_five_comparisons_and_up_to_five_reserves(tmp_path):
    doc, _ = m.build_document(world(tmp_path))
    plym = case_of(doc, "town/plym")
    assert len(plym["comparisons"]) == 5
    assert [c["rank"] for c in plym["comparisons"]] == [1, 2, 3, 4, 5]
    assert [c["rank"] for c in plym["reserves"]] == [6, 7, 8, 9]  # c1-c8 + guess = 9 candidates
    dist = [c["distance"] for c in plym["comparisons"] + plym["reserves"]]
    assert dist == sorted(dist)


def test_multi_town_case_is_matched_on_summed_features(tmp_path):
    doc, _ = m.build_document(world(tmp_path))
    gr = case_of(doc, "town/gran")
    assert gr["features"]["total"] == 660
    assert gr["features"]["under18_share"] == pytest.approx(100 / 660, abs=1e-6)
    assert "household-weighted" in gr["income_method"]
    assert gr["pool_checks"]["case"]["total_2000"] == 660 and gr["pool_checks"]["case"]["total_2020"] == 660


def test_pool_checks_flag_towns_outside_a_factor_of_three(tmp_path):
    doc, _ = m.build_document(world(tmp_path))
    gr = case_of(doc, "town/gran")  # 660 people; c8 has 400, nobody is >3x away in this world
    plym = case_of(doc, "town/plym")
    checks = {c["entity"]: c for c in plym["pool_checks"]["towns"]}
    assert set(checks) == {c["entity"] for c in plym["comparisons"] + plym["reserves"]}
    c7 = checks["town/c7"]
    assert c7["ratio_2000"] == pytest.approx(700 / 500) and c7["within_factor_3_2000"] is True
    assert c7["group"] in ("comparison", "reserve")
    assert plym["pool_checks"]["factor"] == 3 and plym["pool_checks"]["warnings"] == []
    assert gr["pool_checks"]["warnings"] == []


def test_pool_check_warns_when_a_comparison_is_more_than_three_times_bigger(tmp_path):
    towns = [town("town/case", "windsor", **BASE)] + [
        town(f"town/b{i}", "windsor", total=500 * (i + 1) ** 2, under18=100, age65=80, income=40000 + 1000 * i)
        for i in range(5)
    ]
    root = write_world(tmp_path, towns, [dict(town="town/case", vote=2009, last_open="2008-09", merger_fy=2019)])
    doc, _ = m.build_document(root)
    case = doc["cases"][0]
    checks = {c["entity"]: c for c in case["pool_checks"]["towns"]}
    assert checks["town/b0"]["within_factor_3_2000"] is True
    assert checks["town/b2"]["within_factor_3_2000"] is False   # 4500 vs 500
    assert "town/b2" in case["pool_checks"]["warnings"]


def test_a_case_with_too_few_candidates_raises(tmp_path):
    towns = [
        town("town/case", "windsor", **BASE),
        town("town/a", "windsor", total=520, under18=90, age65=85, income=41000),
        town("town/b", "windsor", total=480, under18=110, age65=75, income=39000),
    ]
    root = write_world(tmp_path, towns, [dict(town="town/case", vote=2009, last_open="2008-09", merger_fy=2019)])
    with pytest.raises(m.InsufficientComparisons, match="town/case"):
        m.build_document(root)


def test_run_writes_comparisons_and_provenance_and_is_repeatable(tmp_path):
    root = world(tmp_path / "w")
    out = tmp_path / "out"
    m.run(root, out)
    first = (out / "comparisons.yaml").read_bytes()
    prov = yaml.safe_load((out / "provenance.yaml").read_text())
    assert prov["kind"] == "derived" and prov["derivation"]["run_by"] == "uv run econ match"
    refs = {i["ref"] for i in prov["derivation"]["inputs"]}
    assert "warehouse/census/decennial-town.yaml" in refs and "registry/school-closures.yaml" in refs
    assert any(r.endswith("Vermont-Education-Dashboard-Enrollment-2004-2026.csv") for r in refs)
    m.run(root, out)
    assert (out / "comparisons.yaml").read_bytes() == first
    assert m.run(root, out, check=True) == 0
    (out / "comparisons.yaml").write_text("changed: true\n")
    assert m.run(root, out, check=True) == 1
