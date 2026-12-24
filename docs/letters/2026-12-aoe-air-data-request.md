# Request to the Agency of Education for the data it gave the foundation formula consultant

> **DRAFT - not sent; for James Nadeau to review.**
> Nothing in this file has been sent to anyone. Names, addresses and contact details are placeholders.
> The notes for James at the end must be deleted before sending.

**To:** [AOE data team / school finance contact - name and address to fill in]
**Cc:** [optional]
**From:** James Nadeau, [title / affiliation], [email], [phone]
**Date:** [date sent]
**Subject:** Request for the AOE data files behind the December 2026 foundation formula report

---

Dear [name],

I run a public project that rebuilds Vermont's education tax rates from the State's own published files. It is at https://vermont-school-budgets.org/, and its code and data are public. We are building a calculator that shows a district what the foundation formula in Act 73 of 2025 would pay it. We show only what the State and its consultant publish. We do not predict, score or rank anything.

On December 1, 2026, the Joint Fiscal Office released the report that Act 73 asked for: *Education Finance in Vermont: Refining the Act 73 Foundation Formula*, by the American Institutes for Research (AIR). We read the all-volumes file at https://legislature.vermont.gov/assets/Legislative-Reports/Education-Finance-in-Vermont-Refining-the-Act-73-Foundation-Formula-All-Volumes.pdf. The report says its numbers rest on files that AOE gave AIR. We could not find those files on the Agency's pages that we read. This letter asks for them, so our calculator can use the same counts AIR used instead of our own rough rebuilds.

## What the report says AOE provided

All page numbers are the report's own page labels. "TA" is the report's Technical Appendix.

| Input | What the report says | Where |
|---|---|---|
| District worksheet | "a district modeling worksheet provided by the Vermont Agency of Education (VT AOE) in February 2026". The file "has student counts calculated as long-term average daily membership, economically disadvantaged percentage, English learner percentage, student counts by grade level and PK, and CTE percentage." | TA p. C-14 |
| Student counts | "Total student counts (VT AOE, March 2026; 2018 data updated May 2026)", by school, and "Student counts by grade (VT AOE, March 2026; 2018 data updated May 2026)" | TA Exhibit A-1, pp. A-2 and A-3; Exhibit C-3, pp. C-11 and C-12 |
| Lunch counts | "Free or reduced-price lunch student counts (VT AOE, March 2026)" | TA Exhibit A-1, p. A-2 |
| Special education counts | Exhibit A-1 says "Special education student counts by cost category (VT AOE, March 2026)". Exhibit C-3 says "Special education student counts by disability category (VT AOE, March 2026)". | TA pp. A-2, C-11, C-12 |
| English learner counts | "English learner student counts by cost category (VT AOE, March 2026)" | TA Exhibit A-1, p. A-2; Exhibit C-3, p. C-12 |
| Career and technical education (CTE) counts | "CTE counts by sending school, CTE center, and program (VT AOE, February 2026)". Also: "Data provided by Vermont AOE included raw counts of students by CTE program type, not FTE counts." | TA Exhibit A-1, p. A-3; Vol. V p. 4, footnote 2 |
| Spending and revenue | "Fiscal expenditures (VT AOE, February 2026)"; "fiscal data on revenues provided by VT AOE"; "district end-of-year financial data provided by the Vermont Agency of Education" | TA p. A-2 and p. C-14; Vol. V p. 11 |
| Outcomes | "In a few cases, data for 2025 were not yet available online and AOE provided the data to us directly." | Vol. I p. 4 |
| School locations | "School latitude and longitude (VT AOE, March 2026)" | TA Exhibit A-1, p. A-3 |

## What we have already, so you need not resend it

From AOE's public pages and earlier files the Agency sent us:

| What | File | How we got it |
|---|---|---|
| Staff FTE, salary and benefits by school and job category, FY2020 to FY2026 | `edu-teacher-and-staff-fte-report-fy2020-fy2026.xlsx` (7,259,062 bytes) | Public AOE page, "Teacher and Staff FTE Report", dated June 12, 2026 |
| School counts by grade, 2004 to 2026 | `Vermont-Education-Dashboard-Enrollment-2004-2026.csv` (2,784,281 bytes) | data.vermont.gov, dataset 3y6q-qqc7 |
| Resident student counts by town and supervisory union, in grade bands, with English learner and free or reduced-price lunch counts, school years 2024 to 2026 | `ADM_Sums_by_ADMTDIST_Across_Years.xlsx` (59,915 bytes) and the query that made it | Sent by AOE in October 2026 |
| Per-pupil spending (EdSpend), FY2023 to FY2026 | `EdSpend_LTWADM_FY26_FY25_FY24_FY23.xlsx` (280,592 bytes) | Sent by AOE in October 2026 |

We also have the federal special education child count by disability type, by district, for 2023-24 and 2024-25. It hides small counts, and it stops at the district.

Hashes for each file are in the appendix.

## What we are asking for

**1. The district worksheet.** The February 2026 district modeling worksheet AIR describes on p. C-14: long-term average daily membership, economically disadvantaged percentage, English learner percentage, counts by grade level and prekindergarten, and CTE percentage, for each district AIR used. This one file matters most to us.

**2. School-level counts behind the weights.** For each school and each year AIR used (2018 to 2025, per Exhibit A-2), the counts listed in Exhibit A-1 and Exhibit C-3: total students, students by grade, free or reduced-price lunch students, English learners, and students with disabilities.

**3. Special education counts, and what the categories are.** The counts as AOE gave them, by whatever category AOE uses. Exhibit A-1 says "cost category" and Exhibit C-3 says "disability category". Please tell us which is right, which categories exist (for example the Act 73 categories A, B and C), and how a student is placed in one.

**4. The English learner counts, and what "cost category" means for them.** Exhibit A-1 says English learner counts are "by cost category". Is that the WIDA level or something else?

**5. CTE counts.** The raw counts of students by CTE program type, by sending school and CTE center (Vol. V p. 4, footnote 2), and the list of Vermont program codes that do not match standard federal codes (for example "PTXP" and "PTF01") with what each one means.

**6. Spending and revenue.** The school-level operating expenditure file and the district revenue files AIR used. If these are the same files as the EdSpend workbook above, please say so.

**7. Directly provided outcome data.** The 2025 outcome files AOE gave AIR before they were posted online, and when they will be posted.

**8. Layouts and hidden counts.** For each file: the column names and what each means, which small counts AOE hides, below what size, and how a hidden count appears. We show a hidden count as hidden. We never fill it in or treat it as zero.

**9. Release.** Can these files be posted publicly, for example on data.vermont.gov, and by when? If they cannot be shared, please tell us the Agency's reason and which items, if any, there is a public summary for. If a public-records request is the right way to ask, tell us and we will file one.

## How we would use the data

- We show figures as the Agency gives them, with the school year and the file named beside each.
- A hidden value stays hidden. A missing school or year shows as missing.
- We do not score, rank or grade any school, district or group.
- We would check our calculator against the report's own totals. For example, the report says the formula adds up to $2,128.3 million for 2025 against $2,125.2 million of actual funding (Vol. III p. 33).
- Everything we publish links back to the Agency's page for the file.

Thank you for your time, and for the work on the data behind this report.

Sincerely,
[signature]

---

## Appendix: the files named in this letter

| File | Address | Bytes | sha256 |
|---|---|---|---|
| Education Finance in Vermont: Refining the Act 73 Foundation Formula, all volumes (PDF) | `https://legislature.vermont.gov/assets/Legislative-Reports/Education-Finance-in-Vermont-Refining-the-Act-73-Foundation-Formula-All-Volumes.pdf` | 14,415,745 | `f86400953695ec519fc523dca79c14f48fd12004cf3b032075f41573918a9c06` |
| `edu-teacher-and-staff-fte-report-fy2020-fy2026.xlsx` | `https://education.vermont.gov/sites/aoe/files/documents/edu-teacher-and-staff-fte-report-fy2020-fy2026.xlsx` | 7,259,062 | `fc32e748e8264ebc0938b7a6a2ec15ff5cd07260d302e1cc702afdcd661417fd` |
| `ADM_Sums_by_ADMTDIST_Across_Years.xlsx` | sent by AOE, October 2026 | 59,915 | `f69447bd62203e3007d0709e4c0939053adaeadc410e2ac67b1fca1c54410d94` |
| `EdSpend_LTWADM_FY26_FY25_FY24_FY23.xlsx` | sent by AOE, October 2026 | 280,592 | `8c9576a0929ae0652106823dc1c6ccbbd9d9ddc868a5db665fa85b1fab202978` |

The report file and the staff file were fetched on December 21, 2026 with the project's fetch tool (`npm run vt:fetch`), HTTP 200 for each.

---

## Notes for James (delete before sending)

- **Not sent, and nothing is signed.** Fill in the recipient, your title and contact details, and the date. I do not know who at AOE owns these files. The AOE site offers a general address (`aoe.edinfo@vermont.gov`) and a public-records request link. Pick the route you prefer; the letter works for any of them.
- **Overlap with PR #199.** Question 7 of that letter (the equity-data request) already asks for district counts of special education cost categories and CTE tiers. This letter asks for the full set. If both go, send this one and cut question 7 from the other, or send them together and say so.
- **Quotes.** Every quoted phrase in the first table was matched by script against the text of the all-volumes PDF, except the CTE counts line, which the PDF's table layout splits across two lines; I read that one by eye. Page labels are the report's own, taken from the page footer nearest each quote (I ran this by script on the extracted text and did not re-open the PDF in a viewer to confirm a page). The $2,128.3 million and $2,125.2 million figures are from Vol. III Exhibit on p. 33, also read from the extracted text.
- **Exhibit A-1 and Exhibit C-3 disagree** on whether special education counts are "by cost category" or "by disability category". Question 3 asks AOE rather than guessing. The report's Vol. IV Exhibit 12 (p. 37) does sort disability types into the four weight groups, so the answer may be "disability type"; our federal file by type reproduces the report's group shares for 2024-25 (see `intake/federal-gap-data/README.md` on the local branch `data/federal-gap-data`, not pushed yet).
- **"English learner counts by cost category"** (Exhibit A-1) is the report's phrase and I could not tell what it means. Question 4 asks.
- **Dates.** "Sent by AOE, October 2026" for the two workbooks comes from our own intake records (`provenance.yaml` retrieved dates 2026-10-15 and 2026-10-22), not from an AOE message. Check before sending.
- **What I did not check.** I did not open the Exhibit tables in a PDF viewer, only the extracted text, so a table that extracted badly could hide a mistake. I did not look for any of these files on data.vermont.gov, so the claim that we cannot find them is from the AOE pages I read (the staff report page and the dashboard pages in PR #199), not a full search.
- **Tone.** Plain and short on purpose. It does not mention any error found in AOE's calculations; that is in the separate draft letters (PR #178).
- **If AOE sends files**, the next step is an importer per the warehouse-import skill. None is written.
