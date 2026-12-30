# Request to the Agency of Education for current equity data

> **DRAFT - not sent; for James Nadeau to review.**
> Nothing in this file has been sent to anyone. Names, addresses and contact details are placeholders.
> The notes for James at the end must be deleted before sending.

**To:** [AOE data team / Vermont Education Dashboard contact - name and address to fill in]
**Cc:** [optional]
**From:** James Nadeau, [title / affiliation], [email], [phone]
**Date:** [date sent]
**Subject:** Request for current Vermont Education Dashboard data files, and a few related questions

---

Dear [name],

I run a public project that rebuilds Vermont's education tax rates and school comparisons from the State's own published files. It is at https://vermont-school-budgets.org/ and its code and data are public. We are building pages that let a district or a merger committee see, for their own schools, the facts the State's equity work looks at: who is served, what chances students have, how they are doing, what help they get, and what staff and money are behind them. We show only what the State publishes. We do not score or rank anything.

We cannot show current numbers for four measures, because the Vermont Education Dashboard (VED) data files the Agency posts for download are from 2021. This letter asks for current copies, and for answers to a few related questions. We would rather use the Agency's own files than rebuild anything from screenshots.

## What we found

On December 21, 2026 we read the Dashboard's pages at https://education.vermont.gov/accountability-data/vermont-education-dashboard and the dataset page behind each dashboard, and downloaded every file they offer. Each dashboard page says it has a full dataset behind it. For these four, the file we can download is old:

| Dashboard | Dataset page | File posted | What it covers |
|---|---|---|---|
| Staff Information | `/content/ved-staff-information-dataset` | `StaffInformation.xlsx` (labelled "05-02-22"), 1,161,838 bytes | 32,721 rows, school years 2004 to 2021. Five measures: student-to-teacher ratio, student-to-administrator ratio, teacher-to-administrator ratio, average teacher salary, emergency-licensed teachers. |
| Exclusionary Discipline | `/documents/ved-exclusionary-discipline-dataset` | `ExclusionIncidentType.zip` (labelled "12-30-21"), 5,938,104 bytes | 24 CSV files, school years 2018 to 2021, split by incident type with six breakdowns (all students, sex, race, English learner, free or reduced-price lunch, student support services). |
| Student Characteristics | `/documents/ved-student-characteristics-dataset` | `Student_Characteristics_2021_05_11.zip` (labelled "11-05-21"), 10,175,368 bytes | One workbook. We have not yet opened it, so we cannot say which years it covers. |
| Course Enrollment | `/documents/ved-course-enrollment-dataset` | None. The page is dated November 4, 2021, lists its format as "Archive", and has no file attached. | Not known. |

The sha256 of each file we downloaded is in the appendix, so you can tell whether we have the file you mean.

The Dashboards themselves are live, and show newer years. The files behind them are not on the pages we found. We also searched the State's data portal, data.vermont.gov, by each dashboard's name, and did not find these four there. (We did find files for other dashboards, such as Student Information and Organization Information, so we know the Agency posts some VED files there.)

## What we are asking for

**1. Current copies of the four files.** For each of Staff Information, Exclusionary Discipline, Student Characteristics and Course Enrollment, the full dataset behind the current dashboard, for every school year the dashboard now shows, in the same layout as the posted files if possible (CSV or XLSX). We would use them as they are. We would credit the Agency and the dashboard, give the school year of every figure, and not change a figure.

**2. How each file hides small counts.** For each, which values are hidden to protect students (and below what count), and how a hidden value appears in the file (blank, a symbol, a range). We show a hidden value as hidden. We never fill it in or treat it as zero.

**3. A data layout for each file.** The column names and what each means, including what "school", "supervisory union" and "state" figures are, and for Staff Information, how each ratio is worked out and from which count.

**4. Where the Agency will post them.** If the Agency plans to post current files on data.vermont.gov or on the Dashboard pages, a date, so we can wait for the public file instead of asking for a one-time copy.

## Related questions

**5. Course Enrollment.** Is there a downloadable file for the advanced-courses measure on the Dashboard? If not, is a data-only export possible?

**6. Measures the Dashboards do not show.** The State's merger-tools project asks for measures of student access and supports beyond what we can find in the Dashboards: work-based learning, extracurricular activities, mental health supports, multi-tiered systems of support, career and technical education, early college and dual enrollment, early intervention, and which programs a school offers. For each, does the Agency collect it, and at what level (student, school, district)? Is any of it published, or releasable?

**7. Counts for the new funding formula.** The report to the Legislature on the Act 73 foundation formula (American Institutes for Research, 2026) lists "special education student counts by cost category (VT AOE, March 2026)" and "CTE counts by sending school, CTE center, and program (VT AOE, February 2026)" among its sources. Are district-level counts of students by those special education cost categories, and of career and technical education full-time-equivalent students by program cost tier, available to us? If they cannot be shared, is there a public summary, and what is the Agency's reason?

## How we would use the data

- We show figures as the Agency publishes them, with the school year and the source named beside each.
- A hidden value stays hidden. A missing school or year shows as missing.
- We do not score, rank or grade any school, district or group.
- Everything we publish links back to the Agency's page for that figure.

If a public-records request is the right way to ask for any of this, please tell us and we will file one.

Thank you for your time, and for the work on the Dashboards.

Sincerely,
[signature]

---

## Appendix: the files we downloaded (December 21, 2026)

Fetched from education.vermont.gov with the project's fetch tool (`npm run vt:fetch`), HTTP 200 for each.

| File | Address | Bytes | sha256 |
|---|---|---|---|
| `StaffInformation.xlsx` | `https://education.vermont.gov/sites/aoe/files/documents/StaffInformation.xlsx` | 1,161,838 | `62af3d544e3f14935ba967b2b34e4b26ae541722aef4372fbefda7aff52c857b` |
| `ExclusionIncidentType.zip` | `https://education.vermont.gov/sites/aoe/files/documents/ExclusionIncidentType.zip` | 5,938,104 | `fb7a91ebae298e41499182e0b6a959a18eb075f0b8d10f463657144d7309a8e1` |
| `Student_Characteristics_2021_05_11.zip` | `https://education.vermont.gov/sites/aoe/files/documents/Student_Characteristics_2021_05_11.zip` | 10,175,368 | `671aa38bcbbbc67b8e0c36828bd0a9fd0ee1676a39929ca8345376b9b6fcb774` |

The Staff Information workbook's latest school year (2021) and row count (32,721) were counted by a script over the downloaded file. The Exclusionary Discipline file names (2018 to 2021) are from the zip's own listing.

---

## Notes for James (delete before sending)

- **Not sent, and nothing is signed.** Fill in the recipient, your title and contact details, and the date. I do not know who at AOE owns the Dashboard data. The Dashboard pages offer a data request form (`https://www.cognitoforms.com/VermontAgencyOfEducation/DataRequestForm`), a general address (`aoe.edinfo@vermont.gov`) and a public-records request link. Pick the route you prefer; the letter works for any of them.
- **What I did not check.**
  - I did not open `Student_Characteristics.xlsx`, so the letter says we do not know its years.
  - My search of data.vermont.gov was a search of its catalog by name, not a full listing. If you know the files are there, cut that paragraph.
  - I did not count the Exclusionary Discipline rows or find its latest year inside the CSVs; the 2018 to 2021 range is from the file names.
  - The list of measures in question 6 comes from our own gap analysis of the State's merger-tools request for proposals (`docs/aoe-rfp-gap-analysis.md`), not from an AOE document. Cut any you do not want to ask about.
- **Question 7 ties to the AIR card.** It asks for the two counts our AIR-formula card cannot fill by district today. The card shows an "at least" figure until those counts are typed in. If AOE says no, the card stays as it is.
- **Tone.** Short and plain on purpose. It does not mention any error found in AOE's calculations; that is in the separate draft letters (PR #178).
- **If AOE sends files**, the next step is the importer work in the stand-in plan (Tasks 12 and 13, PR #196), which is on hold until current files exist.
