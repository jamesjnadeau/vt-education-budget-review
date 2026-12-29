import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';
import { SMALL_SCHOOL_CAP } from '@vt-budget/model';

import { parseMode } from './adjusted-mode.ts';
import {
  CAP_IN_USE_NOTE,
  SUGGESTIONS_HEADING,
  densityCeilingOf,
  findRowByName,
  headingLine,
  helpLines,
  nextFreeRow,
  schoolYearsJson,
  schoolYearsOf,
  suggestSchools,
  suggestionLine,
  suggestionNote,
  type DistrictSchoolsData,
} from './district-schools.ts';
import { loadLowerLimitFixture } from './fixtures/combiner-lower-limit-fixture.ts';
import type { RawParameterSet } from './foundation-params.ts';
import { parametersFor } from './model-compute.ts';

/** Combiner-shaped data with one district holding `schools` (name, average_enrollment). */
function oneDistrict(schools: Array<[string, number | null]>): DistrictSchoolsData {
  return { districts: { 'ud/test': { schools: schools.map(([name, average_enrollment]) => ({ name, average_enrollment })) } } };
}

describe('suggestSchools', () => {
  // The values are the fixture's own (combiner-lower-limit.fixture.json, cut from combiner.json).
  const data = loadLowerLimitFixture();

  it('keeps a school under 250 (Alburgh, 173.5)', () => {
    expect(suggestSchools('town/alburgh', data)).toEqual([{ name: 'Alburgh Community Education Center', enrollment: 173.5 }]);
  });

  it('keeps a school with no figure and drops the two at 250 or more (Fairfax: 469.5, 396, null)', () => {
    // Fairfax lists Bellows Free Academy Elementary (469.5), High School (396) and Middle School (null).
    expect(suggestSchools('town/fairfax', data)).toEqual([{ name: 'Bellows Free Academy Middle School (Fairfax)', enrollment: null }]);
  });

  it('keeps Fletcher (90.5) and Bingham Memorial (86.5), in the data’s order', () => {
    expect(suggestSchools('town/fletcher', data)).toEqual([{ name: 'Fletcher Elementary School', enrollment: 90.5 }]);
    // Addison Central lists Bingham 86.5, Bridport 45, Middlebury ID #4 334.5, MUHS 516.5, MUMS 381.5,
    // Salisbury 76, Weybridge 43.5: the four under 250 stay, in that order.
    expect(suggestSchools('ud/addison-central-55', data)).toEqual([
      { name: 'Bingham Memorial School', enrollment: 86.5 },
      { name: 'Bridport Central School', enrollment: 45 },
      { name: 'Salisbury Community School', enrollment: 76 },
      { name: 'Weybridge Elementary School', enrollment: 43.5 },
    ]);
  });

  it('drops exactly 250 (the top tier is under 250) and keeps 249.9 and null', () => {
    const data2 = oneDistrict([
      ['At 250', 250],
      ['Just under', 249.9],
      ['No figure', null],
      ['Big', 250.1],
    ]);
    expect(suggestSchools('ud/test', data2)).toEqual([
      { name: 'Just under', enrollment: 249.9 },
      { name: 'No figure', enrollment: null },
    ]);
  });

  it('gives none for an unknown district', () => {
    expect(suggestSchools('ud/not-a-district', data)).toEqual([]);
    expect(suggestSchools('', data)).toEqual([]);
  });

  it('gives none for a district with no schools listed, or an empty list', () => {
    expect(suggestSchools('ud/x', { districts: { 'ud/x': {} } })).toEqual([]);
    expect(suggestSchools('ud/test', oneDistrict([]))).toEqual([]);
  });

  it('gives none when every school is 250 or more', () => {
    expect(suggestSchools('ud/test', oneDistrict([['A', 250], ['B', 600]]))).toEqual([]);
  });
});

describe('nextFreeRow (a row is free only when its name and enrollment boxes are both blank)', () => {
  /** Ten rows' boxes: `filled` maps a row to its [name, enrollment]; any other row is blank. */
  const boxes = (filled: Record<number, [string, string]>): { names: string[]; enrollments: string[] } => {
    const rows = Array.from({ length: SMALL_SCHOOL_CAP }, (_, i): [string, string] => filled[i + 1] ?? ['', '']);
    return { names: rows.map(([n]) => n), enrollments: rows.map(([, e]) => e) };
  };
  const free = (filled: Record<number, [string, string]>): number | null => {
    const { names, enrollments } = boxes(filled);
    return nextFreeRow(names, enrollments);
  };

  it('gives row 1 when nothing is filled (rows not on the page yet count as blank)', () => {
    expect(free({})).toBe(1);
    expect(nextFreeRow([], [])).toBe(1);
    expect(nextFreeRow(['A'], [''])).toBe(2);
  });
  it('skips filled rows and takes the first blank one, even with a gap', () => {
    expect(free({ 1: ['A', ''], 2: ['B', '5'] })).toBe(3);
    expect(free({ 1: ['A', ''], 3: ['C', ''] })).toBe(2);
  });
  it('a row with an enrollment typed but no name is not free: the next row is taken', () => {
    expect(free({ 1: ['', '40'] })).toBe(2);
    expect(free({ 1: ['A', ''], 2: ['', '12'] })).toBe(3);
  });
  it('treats boxes holding only spaces as blank', () => {
    expect(free({ 1: ['  ', ' '] })).toBe(1);
  });
  it('gives the last row when only it is free', () => {
    const filled: Record<number, [string, string]> = {};
    for (let r = 1; r < SMALL_SCHOOL_CAP; r++) filled[r] = [r % 2 ? `S${r}` : '', r % 2 ? '' : '9'];
    expect(free(filled)).toBe(SMALL_SCHOOL_CAP);
  });
  it('gives null when all 10 rows hold a name or a number', () => {
    expect(SMALL_SCHOOL_CAP).toBe(10);
    const filled: Record<number, [string, string]> = {};
    for (let r = 1; r <= SMALL_SCHOOL_CAP; r++) filled[r] = r === 4 ? ['', '7'] : [`S${r}`, ''];
    expect(free(filled)).toBeNull();
  });
});

describe('findRowByName', () => {
  it('finds the row (1-based) holding the name', () => {
    expect(findRowByName(['A', 'Bingham Memorial School', 'C'], 'Bingham Memorial School')).toBe(2);
  });
  it('ignores case and extra spaces, at the ends and inside', () => {
    expect(findRowByName(['', '  bingham   MEMORIAL school '], 'Bingham Memorial School')).toBe(2);
    expect(findRowByName(['Bingham Memorial School'], '  bingham memorial SCHOOL')).toBe(1);
  });
  it('gives the first row when the name is in two rows', () => {
    expect(findRowByName(['x', 'Dup', 'dup'], 'DUP')).toBe(2);
  });
  it('gives null when no row holds the name', () => {
    expect(findRowByName(['Bingham Memorial', 'Bridport'], 'Bingham Memorial School')).toBeNull();
    expect(findRowByName([], 'A')).toBeNull();
  });
  it('never matches a blank name, even to a blank row', () => {
    expect(findRowByName(['', '  '], '')).toBeNull();
    expect(findRowByName(['', '  '], '   ')).toBeNull();
  });
});

describe('the public words', () => {
  const years = [2025, 2026] as const;

  it('has the heading', () => {
    expect(SUGGESTIONS_HEADING).toBe('Schools we found for this district');
  });

  it('counts 1 school as singular, 2 as plural, and 0 as no line (the block hides)', () => {
    expect(headingLine(1)).toBe('We found 1 small school.');
    expect(headingLine(2)).toBe('We found 2 small schools.');
    expect(headingLine(6)).toBe('We found 6 small schools.');
    expect(headingLine(0)).toBeNull();
  });

  it('says what each school’s figure covers, with the years, rounding the number shown to a whole student', () => {
    expect(suggestionLine({ name: 'Fletcher Elementary School', enrollment: 90.5 }, years)).toBe(
      'Fletcher Elementary School: about 91 students (average of the 2025 and 2026 school years)',
    );
    expect(suggestionLine({ name: 'Bingham Memorial School', enrollment: 86.5 }, years)).toBe(
      'Bingham Memorial School: about 87 students (average of the 2025 and 2026 school years)',
    );
    expect(suggestionLine({ name: 'A', enrollment: 249.4 }, years)).toBe('A: about 249 students (average of the 2025 and 2026 school years)');
    expect(suggestionLine({ name: 'A', enrollment: 45 }, years)).toBe('A: about 45 students (average of the 2025 and 2026 school years)');
  });

  it('says the State’s latest two counts when the years are unknown', () => {
    expect(suggestionLine({ name: 'Fletcher Elementary School', enrollment: 90.5 }, null)).toBe(
      'Fletcher Elementary School: about 91 students (average of the State’s latest two October 1 counts)',
    );
  });

  it('says there is no count for a school with no figure, with or without years', () => {
    const school = { name: 'Bellows Free Academy Middle School (Fairfax)', enrollment: null };
    expect(suggestionLine(school, years)).toBe('Bellows Free Academy Middle School (Fairfax): we do not have a student count');
    expect(suggestionLine(school, null)).toBe('Bellows Free Academy Middle School (Fairfax): we do not have a student count');
  });

  it('writes the estimate note with the years, and without them', () => {
    expect(suggestionNote(years)).toBe(
      'From the State’s October 1 counts for the 2025 and 2026 school years. The law uses the two years before the budget year, so check this number.',
    );
    expect(suggestionNote(null)).toBe(
      'From the State’s latest two October 1 counts. The law uses the two years before the budget year, so check this number.',
    );
  });

  it('follows the years it is given (never fixed to 2025 and 2026)', () => {
    expect(suggestionNote([2026, 2027])).toContain('for the 2026 and 2027 school years');
    expect(suggestionLine({ name: 'A', enrollment: 5 }, [2026, 2027])).toBe('A: about 5 students (average of the 2026 and 2027 school years)');
  });

  it('gives the help, and adds the density line only above the ceiling it is given', () => {
    const base = [
      'These are small public schools the State lists for this district.',
      'Tick a school to add it.',
      'Then check the number and change it if you know better.',
    ].join(' ');
    expect(helpLines(null, 55)).toEqual([base]);
    expect(helpLines(55, 55)).toEqual([base]);
    expect(helpLines(54.9, 55)).toEqual([base]);
    expect(helpLines(55.1, 55)).toEqual([base, 'These schools only count where 55 or fewer people live in each square mile.']);
    // The ceiling is the parameter's, not a fixed 55 (the example mode's is 50).
    expect(helpLines(52, 50)).toEqual([base, 'These schools only count where 50 or fewer people live in each square mile.']);
    expect(helpLines(80, null)).toEqual([base]);
  });

  it('says every box is in use, with the cap', () => {
    expect(CAP_IN_USE_NOTE).toBe(`All ${SMALL_SCHOOL_CAP} school boxes are in use.`);
    expect(CAP_IN_USE_NOTE).toBe('All 10 school boxes are in use.');
  });

  it('uses curly apostrophes only', () => {
    const words = [
      SUGGESTIONS_HEADING,
      headingLine(1),
      headingLine(2),
      suggestionLine({ name: 'A', enrollment: 1 }, null),
      suggestionLine({ name: 'A', enrollment: null }, null),
      suggestionNote(null),
      suggestionNote(years),
      ...helpLines(99, 55),
      CAP_IN_USE_NOTE,
    ].join(' ');
    expect(words).not.toContain("'");
  });
});

describe('schoolYearsOf', () => {
  it('reads two whole years, in order', () => {
    expect(schoolYearsOf([2025, 2026])).toEqual([2025, 2026]);
  });
  it('gives null for anything else', () => {
    for (const raw of [undefined, null, [], [2025], [2025, 2026, 2027], ['2025', '2026'], [2025.5, 2026], [2026, 2025], 'x', {}]) {
      expect(schoolYearsOf(raw), JSON.stringify(raw)).toBeNull();
    }
  });
});

describe('schoolYearsJson (the page frontmatter’s value for the browser)', () => {
  it('writes small-sparse’s enrollment_school_years as JSON, and null when it is missing', () => {
    expect(schoolYearsJson({ enrollment_school_years: [2025, 2026] })).toBe('[2025,2026]');
    expect(schoolYearsJson({})).toBe('null');
    expect(schoolYearsJson(null)).toBe('null');
    expect(schoolYearsJson('x')).toBe('null');
  });
});

describe('densityCeilingOf (the help’s density line takes the loaded year’s parameter)', () => {
  const sets = JSON.parse(
    readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'generated', 'parameters.json'), 'utf8'),
  ) as RawParameterSet[];

  it('reads weights.small_school.density_ceiling from the parameters the page loads for the year', () => {
    // model/parameters/fy2026.yaml: weights.small_school.density_ceiling value 55.
    expect(densityCeilingOf(parametersFor(parseMode('2026'), sets))).toBe(55);
    // The example mode's synthetic set (exampleParameters): 50.
    expect(densityCeilingOf(parametersFor(parseMode('example'), sets))).toBe(50);
  });

  it('gives null for a year with no such parameter', () => {
    expect(densityCeilingOf(parametersFor(parseMode('1999'), sets))).toBeNull();
  });
});
