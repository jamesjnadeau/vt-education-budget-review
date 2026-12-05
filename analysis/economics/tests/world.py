"""A synthetic repo tree for matching tests: towns, closures, schools, enrollment.

Counties by FIPS: 027 Windsor (the case county), 001 Addison (adjacent to Windsor),
009 Essex (not adjacent to Windsor or Addison).
"""

from __future__ import annotations

import csv
import json
from pathlib import Path

import yaml

COUNTY = {"windsor": "027", "addison": "001", "essex": "009"}


def town(slug, county, total, under18, age65, income, housing=300, seasonal=50):
    """One town's 2000 and 2020 rows; under5 = 0 so under-18 is the 5-17 band."""
    rest = total - under18 - age65
    return {
        "slug": slug,
        "county": county,
        "total": total,
        "under18": under18,
        "age65": age65,
        "income": income,
        "housing": housing,
        "seasonal": seasonal,
        "total2020": total,
    }


def write_world(
    root: Path,
    towns: list[dict],
    cases: list[dict],
    recent: list[str] = (),
    school_years: dict[str, range | list[int]] | None = None,
    unmapped_school_towns: dict[str, str] | None = None,
    no_school: set[str] = frozenset(),
    enrollment_years: range = range(2004, 2021),
):
    """Write the warehouse, registry, derived and intake files a match run reads.

    `school_years[slug]` are the school-year ends in which the town's (mapped)
    school has pupils; default is every year in `enrollment_years`.
    `unmapped_school_towns[slug] = "NAME"` gives the town a school the geocoder
    file does not place, named after the town.
    """
    school_years = school_years or {}
    unmapped = unmapped_school_towns or {}
    root.mkdir(parents=True, exist_ok=True)

    dec = []
    for t in towns:
        idx = len(dec) + 1
        geoid = f"50{COUNTY[t['county']]}{idx:05d}"
        rest = t["total"] - t["under18"] - t["age65"]
        years = {
            "2000": {
                "total": t["total"],
                "age": {"under5": 0, "a5_17": t["under18"], "a18_34": rest // 2, "a35_64": rest - rest // 2, "a65plus": t["age65"]},
                "housing_units": t["housing"],
                "seasonal_vacant": t["seasonal"],
                "median_hh_income": t["income"],
                "poverty_universe": t["total"],
                "below_poverty": 1,
            },
            "2020": {
                "total": t["total2020"],
                "age": {"under5": 0, "a5_17": 0, "a18_34": 0, "a35_64": t["total2020"], "a65plus": 0},
                "housing_units": t["housing"],
                "seasonal_vacant": t["seasonal"],
            },
        }
        dec.append({"entity": t["slug"], "geoid": geoid, "years": years})
    _dump(root / "warehouse/census/decennial-town.yaml", {"schema_version": "1.0", "towns": dec})

    reg_cases = []
    for c in cases:
        entry = {
            "town": c["town"],
            "school": "X School",
            "closure_vote": {"year": c["vote"], "citation": {"url": "https://example.org", "title": "t", "page": "1"}},
            "last_year_open": c["last_open"],
            "merger": (
                {"vote": {"year": 2017}, "effective_fy": c["merger_fy"], "citation": {}} if c.get("merger_fy") else None
            ),
            "status": c.get("status", "proposed"),
            "notes": None,
        }
        if entry["status"] == "approved":
            entry["approved_by"], entry["approved_on"] = "user", "2026-12-05"
        if entry["status"] == "rejected":
            entry["status_note"] = "dropped by user"
        if c.get("joined_with"):
            entry["joined_with"] = c["joined_with"]
            entry["label"] = c["label"]
        reg_cases.append(entry)
    _dump(
        root / "registry/school-closures.yaml",
        {
            "schema_version": "1.0",
            "cases": reg_cases,
            "recent_closures": [{"town": s, "school": "R", "year": 2024, "citation": {}} for s in recent],
        },
    )

    schools, placed, rows = [], [], []
    for n, t in enumerate(towns, start=1):
        slug = t["slug"]
        if slug in no_school:
            continue
        years = school_years.get(slug, enrollment_years)
        ps = f"PS{n:03d}"
        if slug in unmapped:
            # a school the geocoder file does not place; only its name ties it to the town
            name = unmapped[slug]
            schools.append({"slug": f"school/{slug[5:]}-x", "name": name, "aoe_org_id": ps,
                            "grade_span_class": "elementary", "effective_to": None})
        else:
            name = f"{slug[5:].upper()} ELEMENTARY"
            schools.append({"slug": f"school/{slug[5:]}-elem", "name": name, "aoe_org_id": ps,
                            "grade_span_class": "elementary", "effective_to": None})
            placed.append({"school": f"school/{slug[5:]}-elem", "municipality": slug, "geoid": "0", "note": None})
        rows.extend(_row(y, ps, name, 20) for y in years)
    (root / "registry/entities").mkdir(parents=True, exist_ok=True)
    (root / "registry/entities/school.json").write_text(json.dumps({"records": schools}))
    _dump(root / "derived/school-municipality/vt-school-municipality.yaml", {"schema_version": "1.0", "schools": placed})
    (root / "registry/entities/town.json").write_text(
        json.dumps({"records": [{"slug": t["slug"], "name": t["slug"][5:].replace("-", " ").upper()} for t in towns]})
    )

    d = root / "intake/aoe-enrollment/2026-dashboard"
    d.mkdir(parents=True, exist_ok=True)
    cols = ["School Year", "Supervisory Union Identifier", "Supervisory Union Name", "School Identifier", "Organization Name",
            "Preschool", "Kindergarten Full Time", "Kindergarten Part Time", "First Grade", "Second Grade", "Third Grade",
            "Fourth Grade", "Fifth Grade", "Sixth Grade", "Seventh Grade", "Eighth Grade", "Ninth Grade", "Tenth Grade",
            "Eleventh Grade", "Twelfth Grade", "Adult Without Diploma", "Adult With Diploma", "Total",
            "Non Preschool Total", "Data Collection Name"]
    with (d / "Vermont-Education-Dashboard-Enrollment-2004-2026.csv").open("w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=cols)
        w.writeheader()
        for r in rows:
            w.writerow(r | {c: 0 for c in cols if c not in r})
    return root


def _row(year, ps, name, k6):
    return {
        "School Year": year,
        "Supervisory Union Identifier": "SU1",
        "Supervisory Union Name": "SU",
        "School Identifier": ps,
        "Organization Name": name,
        "Kindergarten Full Time": k6,
        "Total": k6,
        "Non Preschool Total": k6,
        "Data Collection Name": "DC#06_FALL_ADM_Official",
    }


def _dump(path: Path, doc) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(yaml.safe_dump(doc, sort_keys=False))
