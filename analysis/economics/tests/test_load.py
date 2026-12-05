import polars as pl

from econ import load


def row(df: pl.DataFrame, **where):
    out = df
    for k, v in where.items():
        out = out.filter(pl.col(k) == v)
    assert out.height == 1, f"{where} matched {out.height} rows"
    return out.row(0, named=True)


def test_decennial_is_long_with_entity_and_year(root):
    df = load.decennial(root)
    assert {"entity", "year", "total", "under5", "a5_17", "a18_34", "a35_64", "a65plus",
            "housing_units", "seasonal_vacant", "median_hh_income", "below_poverty",
            "poverty_universe"} <= set(df.columns)
    assert df.height == 4  # alpha x3 years + beta x1
    a = row(df, entity="town/alpha", year=2000)
    assert a["total"] == 500 and a["under5"] == 20 and a["a65plus"] == 100
    assert a["median_hh_income"] == 40000 and a["geoid"] == "5002711111"
    # Income and poverty exist for 2000 only; later years are null, not 0.
    assert row(df, entity="town/alpha", year=2010)["median_hh_income"] is None
    # age bands add up to the total
    assert (df.select(pl.sum_horizontal("under5", "a5_17", "a18_34", "a35_64", "a65plus") - pl.col("total"))
            .to_series() == 0).all()


def test_acs_blanks_are_null_with_their_reason(root):
    df = load.acs(root)
    assert {"entity", "year", "measure", "estimate", "moe", "blank_reason"} <= set(df.columns)
    gini09 = row(df, entity="town/alpha", year=2009, measure="gini")
    assert gini09["estimate"] is None and gini09["moe"] is None
    assert gini09["blank_reason"] == "not_computed"
    inc10 = row(df, entity="town/alpha", year=2010, measure="median_hh_income")
    assert inc10["estimate"] is None and inc10["blank_reason"] == "suppressed"
    # A real estimate with no margin keeps the estimate; the margin is null.
    pov = row(df, entity="town/alpha", year=2010, measure="below_poverty")
    assert pov["estimate"] == 25 and pov["moe"] is None and pov["blank_reason"] is None
    assert row(df, entity="town/alpha", year=2009, measure="population")["moe"] == 122
    assert row(df, entity="town/alpha", year=2010, measure="population")["period_start"] == 2006


def test_pep(root):
    df = load.pep(root)
    assert df.columns[:3] == ["entity", "year", "population"]
    assert row(df, entity="town/alpha", year=2001)["population"] == 505
    assert row(df, entity="town/alpha", year=2001)["source_file"] == "sub-est00int.csv"
    assert df.height == 3


def test_tax_reads_history_and_current_and_tolerates_gaps(root):
    df = load.tax(root)
    # history year with data, including a by-eye flag and a spending gap
    a = row(df, entity="town/alpha", year=2010)
    assert a["homestead_rate"] == 1.5082 and a["cla"] == 0.9198 and a["read_by_eye"] is False
    assert a["source"] == "tax-rates-history"
    # the year's statewide base rates travel with each row: homestead per town, nonresidential from the year's header
    assert a["statewide_base_rate"] == 0.87 and a["statewide_base_nonres_rate"] == 1.36
    b = row(df, entity="town/beta", year=2010)
    assert b["read_by_eye"] is True
    assert b["spending_per_equalized_pupil"] is None
    assert "no row" in b["spending_gap_reason"]
    assert a["spending_gap_reason"] is None
    # a year with no Tax Department table: a labelled gap row, never a rate
    g = row(df, entity="town/alpha", year=2014)
    assert g["homestead_rate"] is None and g["cla"] is None
    assert "page scans" in g["gap_reason"]
    assert g["spending_per_equalized_pupil"] == 11075.22
    # FY2020+ workbook years map town names to registry slugs and rename nonhomestead
    c = row(df, entity="town/alpha", year=2021)
    assert c["homestead_rate"] == 1.7 and c["nonresidential_rate"] == 1.5
    assert c["source"] == "tax-rates"
    assert row(df, entity="town/mt-holly", year=2021)["cla"] == 0.9
    # a name that places in no registry town is reported, not dropped silently
    assert df.filter(pl.col("entity").is_null()).is_empty()
    assert "Warren Gore" in load.tax_unplaced(root)


def test_zbp_zero_is_not_a_gap(root):
    df = load.zbp(root)
    assert row(df, entity="town/alpha", year=1995)["establishments"] == 0
    assert row(df, entity="town/alpha", year=1994)["size_1_4"] == 8
    g = row(df, entity="town/beta", year=1994)
    assert g["establishments"] is None and "80 percent" in g["gap_reason"]


def test_dol_gap_keeps_reason_and_private_series(root):
    df = load.dol(root)
    assert row(df, entity="town/alpha", year=2000)["employment"] == 220
    g = row(df, entity="town/alpha", year=2001)
    assert g["establishments"] is None and "no Total Covered row" in g["gap_reason"]
    assert g["private_establishments"] == 9


def test_sos_absent_file_returns_empty_frame_with_columns(root):
    df = load.sos(root)
    assert df.is_empty()
    assert {"entity", "year", "group", "formed", "ended", "ended_administrative"} <= set(df.columns)


def test_sos_reads_groups_and_keeps_zero_apart_from_missing(tmp_path):
    import yaml

    d = tmp_path / "warehouse" / "business"
    d.mkdir(parents=True)
    (d / "sos-town.yaml").write_text(yaml.safe_dump({
        "schema_version": "1.0",
        "towns": [{"entity": "town/alpha", "groups": {
            "entity": {"years": {"2009": {"formed": 5}, "2010": {"formed": 0, "ended": 4, "ended_administrative": 2}}},
            "assumed_name": {"years": {"2024": {"ended": 6, "ended_administrative": 0}}},
        }}],
    }))
    df = load.sos(tmp_path)
    assert df.height == 3
    zero = row(df, entity="town/alpha", year=2010, group="entity")
    assert zero["formed"] == 0 and zero["ended"] == 4 and zero["ended_administrative"] == 2
    before = row(df, entity="town/alpha", year=2009, group="entity")
    assert before["formed"] == 5 and before["ended"] is None  # ended coverage starts in 2010: a gap, not 0
    assert row(df, entity="town/alpha", year=2024, group="assumed_name")["formed"] is None
    assert df.filter(pl.col("year") == 2011).is_empty()  # no entry, no row


def test_closures_expand_joined_towns_and_label(root):
    df = load.closures(root)
    alpha = df.filter(pl.col("case_id") == "town/alpha")
    assert alpha["entity"].to_list() == ["town/alpha"]
    assert alpha["label"].to_list() == ["Alpha"]  # no label in the registry: from the slug
    gd = df.filter(pl.col("case_id") == "town/gamma").sort("entity")
    assert gd["entity"].to_list() == ["town/delta", "town/gamma"]
    assert set(gd["label"].to_list()) == {"Gamma-Delta"}
    assert gd.filter(pl.col("is_primary"))["entity"].to_list() == ["town/gamma"]
    r = row(df, entity="town/alpha")
    assert r["closure_vote_year"] == 2009 and r["last_year_open"] == "2009-10"
    assert r["last_year_open_end"] == 2010
    assert r["merger_effective_fy"] == 2019 and r["year"] == 2009
    assert row(df, entity="town/gamma")["merger_effective_fy"] is None
    assert row(df, entity="town/gamma")["status"] == "approved"


def test_recent_closures(root):
    df = load.recent_closures(root)
    assert df["entity"].to_list() == ["town/beta"] and df["year"].to_list() == [2024]


def test_enrollment_counts_k6_from_the_fall_collection_only(root):
    df = load.enrollment(root)
    assert {"year", "ps_id", "name", "elementary", "total"} <= set(df.columns)
    # year-end rows are ignored; a duplicate fall row is one row
    assert df.filter(pl.col("ps_id") == "PS001").sort("year")["year"].to_list() == [2010, 2011]
    assert row(df, ps_id="PS001", year=2010)["elementary"] == 11  # K full time 5 + grade 1 6
    # a school with only grade 7+ pupils has no elementary enrollment
    assert row(df, ps_id="PS001", year=2011)["elementary"] == 0
    assert row(df, ps_id="PS002", year=2011)["elementary"] == 10  # K 4 + K part 1 + g1 2 + g2 3


def test_schools_join_the_registry_to_the_building_town(root):
    df = load.schools(root)
    assert row(df, ps_id="PS001")["municipality"] == "town/alpha"
    # a registry school the geocoder file does not place has a null town, never a guess
    assert row(df, ps_id="PS003")["municipality"] is None
