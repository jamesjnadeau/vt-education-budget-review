# Research tickets: data the resident-first site needs

Spec: `docs/superpowers/specs/2026-12-09-resident-first-site-design.md`
Status: not started. Not filed on GitHub. No source below has been confirmed to exist.
Rule: before any ticket starts, check `warehouse/`, `registry/` and `intake/` for the data. Fetch
vermont.gov sources with `npm run vt:fetch -- <url> --out <dir>` (see `AGENT.md`). If the data is not
public, the ticket ends with "confirmed not published" and says who was asked.

## T1. Per-school enrollment by year
- Why: closure calculator; per-school views.
- Check first: AOE school-level enrollment reports and the school directory (unknown, to be confirmed).
- Done when: a `warehouse/` file holds enrollment per school per fiscal year with a source link, and
  `npm run validate` passes. Or the gap is recorded as confirmed not published.

## T2. Operating cost per school or building
- Why: closure calculator. Without it the site cannot say what one building costs.
- Check first: whether AOE or any supervisory union publishes school-level spending (unknown).
- Done when: a sourced dataset exists, or "confirmed not published" is recorded.

## T3. Spending by function per district
- Why: "why did my taxes change" slots for staffing and operations.
- Check first: AOE financial reports and the annual budget filings already captured under `warehouse/su-*` (they currently hold one total per year).
- Done when: instruction, support and operations lines exist per district per year, or the gap is recorded.

## T4. Class sizes and student-teacher ratios by school
- Why: class-size view; Act 73 and Act 127 minimums make this a live local question.
- Check first: AOE data and any Act 73 compliance reporting (unknown).
- Done when: a sourced dataset exists, or the gap is recorded.

## T5. Staffing counts (FTE) by district
- Why: staffing driver slot. `warehouse/aoe-adm/gaps.yaml` lists state-placed FTE as "not yet imported".
- Check first: AOE staff reports.
- Done when: FTE by role group per district per year, or the gap is recorded.

## T6. Health insurance and benefits cost
- Why: the commenter named it, and it is a statewide driver one town cannot change.
- Check first: statewide plan and premium figures from the state's school health benefits source, and district budget lines (unknown).
- Done when: statewide figures are captured with source and year, and per-district figures are either captured or recorded as not published.

## T7. Capital spending, debt service and bond votes by district
- Why: capital driver slot. Some budgets already note construction (for example Burlington) with no dataset behind it.
- Check first: district budget documents and bond vote records.
- Done when: a sourced dataset exists, or the gap is recorded.

## T8. Closure and consolidation history
- Why: closure explainer and calculator. The repo has 3 case studies and a list of recent closures with no dates or outcomes.
- Check first: `registry/school-closures.yaml`, `docs/economics/closure-research-findings.md`, news-log entries.
- Done when: each closure since a stated start year has date, district, enrollment at closure, and a source, or the gap is recorded.
