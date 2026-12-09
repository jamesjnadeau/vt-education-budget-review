# AOE student information dashboard

Attendance and graduation percents by school and supervisory union, 2004-2026 (file years), from
data.vermont.gov (dataset fjrz-5mmw). Raw file, never edited; hash in `provenance.yaml`. 50,192 rows.

Columns: SchoolYear, SupervisoryUnionIdentifier, SupervisoryUnionName, OrganizationIdentifier,
OrganizationName, StudentInformationGroup, StudentInformationLabel, SchoolPercentage,
SupervisoryUnionPercentage, StatePercentage.

Facts (spec, "Stage 2 findings and decisions"): percents only, no counts, so percents are never
averaged or totaled for a group. Many school rows have no union percent: 23,731 of the 49,031 school rows (about 48%) have it empty or `null`, and 3,907 of 12,122 (about 32%) of the attendance and four-year graduation rows the compare page reads. The file states no
suppression rule; withheld values show as `***`. Rules: `registry/compare-suppression.yaml`.
