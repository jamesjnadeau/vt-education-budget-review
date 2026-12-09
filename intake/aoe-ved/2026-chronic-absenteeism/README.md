# AOE chronic absenteeism download

Chronic absence by school, district and supervisory union, 2018-2026 (file years), from data.vermont.gov
(dataset u4te-7p3s). Raw file, never edited; hash in `provenance.yaml`. 58,519 rows.

Columns: SchoolYear, ADMINORGID, ADMINORGNAME, OrganizationIdentifier, OrganizationName,
OrganizationType, GroupDescription, GroupType, ChronicallyAbsentCount, ChronicallyAbsentPercent,
NotChronicallyAbsentCount.

Facts (spec, "Stage 2 findings and decisions"): the file states no suppression rule, only that it is
"heavily suppressed" (FERPA). Withheld values show as `***`. Published counts are 0 or 12 and up, but
a hidden school does not mean a count of 1 to 11 (in 123 union-years with one hidden school and a
published union total, the gap was 12 or more in 74), so no range is built. Hidden figures are never
worked back out. Withheld rules: `registry/compare-suppression.yaml`.
