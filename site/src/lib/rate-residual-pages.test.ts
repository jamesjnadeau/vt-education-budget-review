import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { buildJourney, type Journey } from './journey.ts';
import { YEARS } from './years.ts';
import { showsTownRateNotes } from './rate-copy.ts';
import { districtPointerText, residualNoteText, type RateResidual } from './rate-residuals.ts';
import { rateResidualsForYear } from './rate-residuals-year.ts';

/**
 * The /my/ pages' rate notes (plan docs/superpowers/plans/2026-12-20-rate-residual-notes.md, Task 5):
 * a note on the town page of each flagged town with a rate (owner decision Q3), a pointer line on
 * its district page (Q5), none for Norwich (Q4) and none outside the combiner's year (Q11).
 */

const src = (path: string): string => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

describe('the /my/ page sources', () => {
  const town = src('../pages/my/[year]/town/[slug].astro');
  const district = src('../pages/my/[year]/district/[slug].astro');
  it('read the notes through rateResidualsFor, not the old hand list', () => {
    for (const page of [town, district]) {
      expect(page).not.toContain('residualFor(');
      expect(page).not.toContain('RESIDUAL_YEAR');
    }
    expect(town).toContain('rateResidualsFor(year)');
    expect(town).toContain('residualNoteText(');
    expect(district).toContain('rateResidualsFor(year)');
    expect(district).toContain('districtPointerText(');
  });
  it('end the note with the State’s rate line, with a curly apostrophe', () => {
    const note = src('../components/ResidualNote.astro');
    expect(note).toContain('The State’s published rate is shown.');
    expect(note).not.toContain("The State's published rate is shown.");
  });
});

const generated = (name: string): string => fileURLToPath(new URL(`../generated/${name}`, import.meta.url));
const FILES = ['registry.json', 'combiner.json', 'adm-subgroups.json', 'groupings.json', 'journey-years.json', 'parameters.json'];
const HAVE = FILES.every((f) => existsSync(generated(f)));
const load = (name: string) => JSON.parse(readFileSync(generated(name), 'utf8'));

// Skips without site/src/generated: run `npm run build:data`.
describe.skipIf(!HAVE)('the /my/ notes on the real build, as the pages work them out', () => {
  const combiner = HAVE ? load('combiner.json') : null;
  const sets = HAVE ? load('parameters.json') : null;
  const journeys = new Map<number, Journey>();
  const journeyFor = (year: number): Journey => {
    if (!journeys.has(year)) {
      journeys.set(
        year,
        buildJourney(
          {
            registry: load('registry.json').entities,
            combiner,
            subgroups: load('adm-subgroups.json'),
            groupings: load('groupings.json'),
            years: load('journey-years.json'),
          },
          year,
        ),
      );
    }
    return journeys.get(year)!;
  };
  const residuals = (year: number): ReadonlyMap<string, RateResidual> => rateResidualsForYear(year, combiner, sets);

  /** The town page's expressions: note shown when there is one and the page shows a rate. */
  const townNotes = (year: number): Map<string, string> => {
    const map = residuals(year);
    const out = new Map<string, string>();
    for (const page of Object.values(journeyFor(year).towns)) {
      const r = map.get(`town/${page.slug}`);
      const note = r ? residualNoteText(r) : null;
      if (note && showsTownRateNotes(page.rate)) out.set(page.slug, note);
    }
    return out;
  };
  /** The district page's expression. */
  const districtPointers = (year: number): Map<string, string> => {
    const map = residuals(year);
    const out = new Map<string, string>();
    for (const page of Object.values(journeyFor(year).districts)) {
      const pointer = districtPointerText(page.members.filter((m) => map.has(`town/${m.town}`)).length);
      if (pointer) out.set(page.slug, pointer);
    }
    return out;
  };

  it('shows a note on exactly 10 FY2026 town pages', () => {
    expect(Object.keys(journeyFor(2026).towns)).toHaveLength(259);
    const notes = townNotes(2026);
    expect([...notes.keys()].sort()).toEqual([
      'barnard',
      'bridgewater',
      'buels-gore',
      'canaan',
      'hartford',
      'killington',
      'plymouth',
      'pomfret',
      'reading',
      'woodstock',
    ]);
    expect(notes.has('norwich')).toBe(false);
  });

  it('shows the pointer on 1 FY2026 district page: Mountain Views, 7 towns', () => {
    expect(Object.keys(journeyFor(2026).districts)).toHaveLength(53);
    expect([...districtPointers(2026)]).toEqual([
      [
        'mountain-views',
        'The State’s rate for 7 towns in this district is not what this site’s math gets. Each town’s page says why.',
      ],
    ]);
  });

  it('shows no note on any FY2025 or FY2027 page, nor in any other year', () => {
    for (const year of YEARS.filter((y) => y !== 2026)) {
      expect(townNotes(year).size, String(year)).toBe(0);
      expect(districtPointers(year).size, String(year)).toBe(0);
    }
  });

  it('starts Barnard’s note with its published rate', () => {
    const note = townNotes(2026).get('barnard')!;
    // This site's rate moves with #175's rounding, so only the start and the cause are pinned.
    expect(note.startsWith('The State’s rate for Barnard is $1.5399. This site’s math gets $')).toBe(true);
    expect(note).toMatch(/, which is higher\. The State may leave some costs, like paying back a loan for a school building, /);
    expect(note.endsWith('We don’t have those amounts yet, so this site’s math still counts them.')).toBe(true);
  });
});
