/**
 * Average pay by staff category, from AOE's Teacher and Staff FTE Report.
 *
 * AIR says it "used staffing data to calculate average compensation inclusive of
 * salaries and benefits by staff type" and priced the special education service
 * statements with it (Vol. I p. 4; Vol. IV p. 23). The report publishes neither
 * the staff types nor the rates: the Model Statements of Service are images, and
 * only one example (Early Elementary Developmental Delay, Mild; Technical
 * Appendix pp. D-1 to D-6) is printed. So this module does the sum AIR describes
 * on AOE's own categories and offers a PROPOSED match for the roles that one
 * example names. It does not reproduce AIR's rates, and nothing in the formula
 * engine reads it: AIR's weights are published numbers and need no pay.
 *
 * Pure: no I/O. `StaffFteYear` is the shape of a warehouse/aoe-staff-fte record,
 * declared here so the model does not import from tools.
 */

export interface StaffFteYear {
  readonly fiscal_year: number;
  readonly orgs: ReadonlyArray<{
    readonly org_id: string;
    readonly lines: ReadonlyArray<{
      readonly category_no: number;
      readonly total_fte: number;
      readonly salary: number;
      readonly benefits: number;
    }>;
  }>;
}

export interface AveragePay {
  readonly fiscal_year: number;
  readonly category_nos: ReadonlyArray<number>;
  /** Lines with FTE above zero that went into the average. */
  readonly lines: number;
  readonly orgs: number;
  readonly fte: number;
  readonly salary: number;
  readonly benefits: number;
  readonly salary_per_fte: number;
  readonly benefits_per_fte: number;
  /** Salary plus benefits, per full-time equivalent. */
  readonly compensation_per_fte: number;
  /** Dollars on lines that show pay but no FTE. They are left out of the average, not counted as free. */
  readonly left_out_zero_fte_dollars: number;
}

/**
 * Statewide average pay for one or more staff categories in one school year:
 * total dollars over total FTE. Lines with no FTE are left out (and their
 * dollars reported), since dividing by their FTE is undefined and adding their
 * dollars to the numerator would overstate pay.
 */
export function averagePay(year: StaffFteYear, categoryNos: ReadonlyArray<number>): AveragePay {
  const wanted = new Set(categoryNos);
  let fte = 0;
  let salary = 0;
  let benefits = 0;
  let lines = 0;
  let leftOut = 0;
  const orgs = new Set<string>();
  for (const org of year.orgs) {
    for (const l of org.lines) {
      if (!wanted.has(l.category_no)) continue;
      if (l.total_fte <= 0) {
        leftOut += l.salary + l.benefits;
        continue;
      }
      fte += l.total_fte;
      salary += l.salary;
      benefits += l.benefits;
      lines++;
      orgs.add(org.org_id);
    }
  }
  if (fte <= 0) throw new Error(`No FTE in categories ${[...wanted].join(', ')} in FY${year.fiscal_year}`);
  const cents = (n: number): number => Math.round(n * 100) / 100;
  return {
    fiscal_year: year.fiscal_year,
    category_nos: [...wanted].sort((a, b) => a - b),
    lines,
    orgs: orgs.size,
    fte: cents(fte),
    salary: cents(salary),
    benefits: cents(benefits),
    salary_per_fte: cents(salary / fte),
    benefits_per_fte: cents(benefits / fte),
    compensation_per_fte: cents((salary + benefits) / fte),
    left_out_zero_fte_dollars: cents(leftOut),
  };
}

export interface RoleMatch {
  /** The role as the example Model Statement of Services names it. */
  readonly role: string;
  /** AOE staff category numbers proposed for it, or null when AOE has no such category. */
  readonly category_nos: ReadonlyArray<number> | null;
  readonly note: string;
}

export const EXAMPLE_MSOS_SOURCE =
  'AIR Technical Appendix, Appendix D, example Model Statement of Services: Early Elementary, Developmental Delay, Mild (pp. D-1 to D-6)';

/**
 * PROPOSED, not AIR's. The roles are the ones that one example names (read from
 * page images; the report prints no text for them). AIR's other statements name
 * more roles that are not visible. The category numbers are AOE's, from the
 * DATA1 tab of the Teacher and Staff FTE Report; where more than one fits the
 * note says which were left out. Check each against AIR or AOE before relying on it.
 */
export const EXAMPLE_MSOS_ROLES: ReadonlyArray<RoleMatch> = [
  {
    role: 'Special education teacher',
    category_nos: [106],
    note: 'AOE 106 "SPED Ungraded Teachers". Left out: 107 "Itinerant Ungraded Teachers" and 110 "Intensive Special Needs Teacher", which may also serve.',
  },
  {
    role: 'General education teacher',
    category_nos: [102, 103, 104],
    note: 'AOE 102 Kindergarten, 103 Elementary (1-6), 104 Secondary (7-12). The example is early elementary, so 102 and 103 fit it; 104 is for the secondary statements.',
  },
  {
    role: 'Paraeducator',
    category_nos: [111, 112],
    note: 'AOE 111 and 112 are both named "Paraprofessionals" in the file; the difference between them is not explained there.',
  },
  { role: 'Speech-language pathologist (SLP)', category_nos: [206], note: 'AOE 206 "Educational Speech/Language Pathologist".' },
  { role: 'School psychologist', category_nos: [205], note: 'AOE 205 "School Psychologist".' },
  { role: 'Occupational therapist (OT)', category_nos: [208], note: 'AOE 208 "Occupational Therapist". The example names OT only as a consult.' },
  {
    role: 'Speech-language pathology assistant (SLPA)',
    category_nos: null,
    note: 'AOE has no separate category; such staff may be reported under 206 or as paraprofessionals. Not matched.',
  },
  {
    role: 'Contracted SLP and contracted psychologist',
    category_nos: null,
    note: 'Contracted providers are not district staff, so they are not in the staffing report. AIR\u2019s interviews say they cost more per hour (Vol. IV); the rate AIR used is not published.',
  },
];
