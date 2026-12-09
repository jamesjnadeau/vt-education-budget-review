# AOE student information dashboard

Attendance and graduation percents by school and supervisory union, 2004-2026 (file years), from
data.vermont.gov (dataset fjrz-5mmw). Raw file, never edited; hash in `provenance.yaml`. 50,192 rows.

Columns: SchoolYear, SupervisoryUnionIdentifier, SupervisoryUnionName, OrganizationIdentifier,
OrganizationName, StudentInformationGroup, StudentInformationLabel, SchoolPercentage,
SupervisoryUnionPercentage, StatePercentage.

Facts (spec, "Stage 2 findings and decisions"): percents only, no counts, so percents are never
averaged or totaled for a group. Every school row carries its union's percent. The file states no
suppression rule; withheld values show as `***`. Rules: `registry/compare-suppression.yaml`.
