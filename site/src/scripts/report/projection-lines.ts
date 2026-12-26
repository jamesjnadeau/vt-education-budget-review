/**
 * Projected students as report and CSV lines, one copy for both what-ifs: three
 * lines a year (the middle, and the ends of the likely range), what the
 * projection is, and what it cannot see. A group too small for one number has
 * its middle left blank, with the reason.
 */
import { FOUNDATION_YEARS, type FoundationYear } from '@vt-budget/model';

import { csvNumber } from '../../lib/csv.ts';
import { projectedCounts, roundedStudents, studentsLine, type ProjectionInUse } from '../student-projection.ts';
import { UNIT_WORDS, textLine, type ReportLine, type ReportSection } from './report-model.ts';

const place = (section: ReportSection, item: string, year: number | null = null) => ({ section, item, district: '', town: '', year, source: '' });

const ITEM = 'Projected students';

export function projectedStudentLines(section: ReportSection, use: ProjectionInUse, year: FoundationYear): ReportLine[] {
  const { mid, low, high } = projectedCounts(use.offer, year, use.today);
  const line = (item: string, n: number | null): ReportLine => ({
    ...textLine(place(section, item, year), ''),
    value: n === null ? '' : csvNumber(roundedStudents(n), 'pupils'),
    unit: UNIT_WORDS.pupils,
    status: 'our estimate',
    whyBlank: n === null ? studentsLine(use.offer, year, use.today).range : '',
    shown: n === null ? '—' : roundedStudents(n).toLocaleString('en-US'),
    ticked: true,
  });
  return [line(ITEM, mid), line(`${ITEM}, low end of the likely range`, low), line(`${ITEM}, high end of the likely range`, high)];
}

/** Under "What this is": the student counts the new formula used. */
export function projectionAboutLine(): ReportLine {
  return textLine(
    place('about', 'Student counts for the new formula'),
    `Our projection, not the State’s. It changes only the new-formula numbers for ${FOUNDATION_YEARS[0]} to ${FOUNDATION_YEARS.at(-1)}.`,
  );
}

/** Under "What this leaves out". */
export function projectionLimitLines(): ReportLine[] {
  return [
    textLine(place('leaves_out', 'Our projection leaves out'), 'new homes, a school closing, and families choosing another school'),
    textLine(place('leaves_out', 'Our projection'), 'It starts from the State’s preliminary counts for FY2028. The page “How we projected student counts” says how it works and how far off it has been.'),
  ];
}
