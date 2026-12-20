/**
 * The lower-limit words, the share of students the State hid, the notice on
 * Result and the line on Check. Pure functions; a hand-made CombinerData for
 * the exact cases and the real combiner.json (when built) for the pinned shares.
 *
 * The Group 17 share and the check lines of the 30 flagged districts run on the frozen FY2026
 * copy of the switch's inputs (`fixtures/combiner-lower-limit.fixture.json`, cut from
 * combiner.json at origin/main 9eb803e: the 30 `lower_limit_ok` districts, Alburgh, the members
 * of groups 13 and 17, their towns and SUs, and groupings 13 and 17; see
 * `fixtures/combiner-lower-limit-fixture.ts`), because the real data no longer flags any.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import type { LowerLimitCount } from '@vt-budget/model';

import {
  COPY,
  checkLine,
  lowerLimitShare,
  lowerNotice,
  resultNotice,
  shareLine,
  type LowerLimitShare,
} from './combiner-lower-limit.ts';
import type { CombinerAdmBand, CombinerAdmYear, CombinerData, CombinerDistrict } from './combiner-view.ts';
import { loadLowerLimitFixture } from './fixtures/combiner-lower-limit-fixture.ts';

// ---------------------------------------------------------------- fixtures

const published = (value: number): CombinerAdmBand => ({ value, source: 'published' });
const withheld = (low: number | null | undefined, high: number | null = 49): CombinerAdmBand => ({
  value: null,
  source: 'withheld',
  ...(low === undefined ? {} : { range: { low, high } }),
});

const WITHHELD_END = 'is withheld by the state.';

type Bands = CombinerAdmYear['bands'];

function year(y: number, bands: Partial<Bands>): CombinerAdmYear {
  return {
    year: y,
    bands: {
      prekindergarten: published(0),
      kindergarten_through_5: published(0),
      grades_6_through_8: published(0),
      grades_9_through_12: published(0),
      ...bands,
    },
  };
}

function district(slug: string, over: Partial<CombinerDistrict> = {}): CombinerDistrict {
  return {
    entity: slug,
    label: `${slug} School District`,
    su: null,
    towns: [slug.replace(/^.*\//, '')],
    adm_years: [],
    spending: 1000,
    state_placed_fte: 0,
    poverty_185_fpl: 0,
    english_learners: 0,
    act84_decrease: 0,
    blockers: [],
    ...over,
  };
}

function dataOf(...ds: CombinerDistrict[]): CombinerData {
  return {
    fiscal_year: 2026,
    districts: Object.fromEntries(ds.map((d) => [d.entity, d])),
    towns: {},
    sus: {},
    groupings: [],
  };
}

/** A usable lower-limit district: a withheld band (limit above 0) in some years. */
function limited(slug: string, years: CombinerAdmYear[], name = `${slug} School District`): CombinerDistrict {
  const blockers: string[] = [];
  for (const y of years) {
    for (const [band, b] of Object.entries(y.bands)) {
      if (b.source === 'withheld') blockers.push(`Average daily membership for ${band} in ${y.year} ${WITHHELD_END}`);
    }
  }
  return district(slug, { label: name, adm_years: years, blockers, lower_limit_ok: true });
}

/** A district that publishes everything. */
const plain = (slug: string, years: CombinerAdmYear[]) => district(slug, { adm_years: years });

// A: K-5 withheld (limit 30) in both years, the rest 10 + 40 + 20 = 70 each year -> 2 x 100, hidden 2 x 30.
const A = limited('ud/a-1', [
  year(2025, { prekindergarten: published(10), kindergarten_through_5: withheld(30), grades_6_through_8: published(40), grades_9_through_12: published(20) }),
  year(2026, { prekindergarten: published(10), kindergarten_through_5: withheld(30), grades_6_through_8: published(40), grades_9_through_12: published(20) }),
]);
// B: everything published, 2 x 100.
const B = plain('ud/b-2', [
  year(2025, { prekindergarten: published(10), kindergarten_through_5: published(50), grades_6_through_8: published(25), grades_9_through_12: published(15) }),
  year(2026, { prekindergarten: published(10), kindergarten_through_5: published(50), grades_6_through_8: published(25), grades_9_through_12: published(15) }),
]);

// ---------------------------------------------------------------- share

describe('lowerLimitShare on a small hand-made pool', () => {
  it('is the hidden limits over every count, over each pick’s two latest years', () => {
    // A: hidden 60 of 200; B: 0 of 200 -> 60 / 400.
    const s = lowerLimitShare(['ud/a-1', 'ud/b-2'], dataOf(A, B));
    expect(s).not.toBeNull();
    expect(s!.share).toBeCloseTo(0.15, 10);
    expect(s!.hidden).toBe(2);
    expect(s!.counts).toBe(16); // 2 districts x 2 years x 4 bands
  });

  it('uses only the two latest years up to the fiscal year', () => {
    const old = year(2024, { kindergarten_through_5: withheld(500), prekindergarten: published(1) });
    const later = year(2027, { kindergarten_through_5: withheld(500), prekindergarten: published(1) });
    const d = limited('ud/a-1', [old, ...A.adm_years!, later]);
    const s = lowerLimitShare(['ud/a-1'], dataOf(d));
    expect(s!.share).toBeCloseTo(60 / 200, 10);
    expect(s!.hidden).toBe(2);
    expect(s!.counts).toBe(8);
  });

  it('counts only usable picks: a district the mode cannot run adds nothing', () => {
    const stuck = district('ud/stuck-3', {
      adm_years: [year(2026, { kindergarten_through_5: withheld(0) })],
      blockers: [`Average daily membership for kindergarten_through_5 in 2026 ${WITHHELD_END}`],
      lower_limit_ok: false,
    });
    const alone = lowerLimitShare(['ud/a-1'], dataOf(A, stuck))!;
    const both = lowerLimitShare(['ud/a-1', 'ud/stuck-3'], dataOf(A, stuck))!;
    expect(both).toStrictEqual(alone);
  });

  it('is null when no pick is usable, or none is picked', () => {
    const stuck = district('ud/stuck-3', { blockers: ['No count.'], lower_limit_ok: false });
    expect(lowerLimitShare([], dataOf(A))).toBeNull();
    expect(lowerLimitShare(['ud/stuck-3'], dataOf(stuck))).toBeNull();
    expect(lowerLimitShare(['ud/unknown'], dataOf(A))).toBeNull();
  });

  it('has hidden 0 when every count is published', () => {
    const s = lowerLimitShare(['ud/b-2'], dataOf(B))!;
    expect(s.hidden).toBe(0);
    expect(s.share).toBe(0);
    expect(s.counts).toBe(8);
  });

  it('adds the limit, not zero, to the whole, so the share is a share of the limit-filled total', () => {
    const s = lowerLimitShare(['ud/a-1'], dataOf(A))!;
    expect(s.share).toBeCloseTo(60 / 200, 10);
    expect(s.share).not.toBeCloseTo(60 / 140, 3);
  });
});

describe('lowerLimitShare on the real data', () => {
  const file = fileURLToPath(new URL('../generated/combiner.json', import.meta.url));
  const SKIP = 'site/src/generated/combiner.json is missing: run `npm run build:data` to test the real shares';
  const load = (ctx: { skip: (message: string) => never }): CombinerData => {
    if (!existsSync(file)) ctx.skip(SKIP);
    return JSON.parse(readFileSync(file, 'utf8')) as CombinerData;
  };

  it('Group 13’s three usable picks: 0.1272, 4 hidden, 24 counts', (ctx) => {
    const data = load(ctx);
    const s = lowerLimitShare(['ud/champlain-valley-56', 'ud/harwood-60', 'ud/mount-mansfield-401'], data)!;
    expect(s.share).toBeCloseTo(0.1272, 4);
    expect(s.hidden).toBe(4);
    expect(s.counts).toBe(24);
  });

  it('Group 3’s six usable picks: 0.63602, 20 hidden, 48 counts', (ctx) => {
    const data = load(ctx);
    const picks = [
      'ud/ludlow-mt-holly-83',
      'ud/mettawee-84',
      'ud/river-valleys-73',
      'town/stamford',
      'ud/taconic-and-green-regional-63',
      'ud/wells-spring-69',
    ];
    const s = lowerLimitShare(picks, data)!;
    expect(s.share).toBeCloseTo(0.63602, 4);
    expect(s.hidden).toBe(20);
    expect(s.counts).toBe(48);
  });

  it('Group 1’s three: 0.20164, 8 hidden, 24 counts', (ctx) => {
    const data = load(ctx);
    const s = lowerLimitShare(['ud/addison-central-55', 'ud/addison-northwest-54', 'ud/mt-abraham-61'], data)!;
    expect(s.share).toBeCloseTo(0.20164, 4);
    expect(s.hidden).toBe(8);
    expect(s.counts).toBe(24);
  });

  it('Group 17’s seven: nothing hidden, so no share line', () => {
    const data = loadLowerLimitFixture();
    const members = data.groupings.find((g) => g.number === 17)!.members;
    expect(members).toHaveLength(7);
    const s = lowerLimitShare(members, data)!;
    expect(s.hidden).toBe(0);
    expect(shareLine(s)).toBeNull();
  });

  it('gives each real lower-limit district a check line that names its hidden counts', () => {
    const data = loadLowerLimitFixture();
    const flagged = Object.values(data.districts).filter((d) => d.blockers.length > 0 && d.lower_limit_ok === true);
    expect(flagged).toHaveLength(30);
    for (const d of flagged) {
      const line = checkLine(d, data);
      expect(line, d.entity).not.toBeNull();
      expect(line!).toMatch(/^.+: the State hid \d+ of its student counts? \(.+; FY\d{4} and FY\d{4}\)\. We used the lowest they could be\.$/);
    }
  });

  it('gives a district with nothing hidden no check line', (ctx) => {
    const data = load(ctx);
    const none = Object.values(data.districts).filter((d) => d.blockers.length === 0);
    expect(none.length).toBeGreaterThan(0);
    for (const d of none) expect(checkLine(d, data)).toBeNull();
  });
});

// ---------------------------------------------------------------- share line

describe('shareLine', () => {
  const s = (share: number, hidden = 1, counts = 8): LowerLimitShare => ({ share, hidden, counts });

  it('is null when nothing is hidden, whatever the share says', () => {
    expect(shareLine(s(0, 0))).toBeNull();
    expect(shareLine(s(0.4, 0))).toBeNull();
  });

  it('rounds to the nearest whole, not down and not up', () => {
    expect(shareLine(s(0.636))).toBe(
      'About 64 of every 100 students counted here are in a grade group where the State hid a town’s count.',
    );
    expect(shareLine(s(0.1272))).toMatch(/^About 13 of every 100 /); // floor would say 12
    expect(shareLine(s(0.014))).toMatch(/^About 1 of every 100 /); // ceil would say 2
    expect(shareLine(s(0.016))).toMatch(/^About 2 of every 100 /); // floor would say 1
    expect(shareLine(s(0.5))).toMatch(/^About 50 of every 100 /);
  });

  it('reads n = 1 as “About 1 of every 100 students …”', () => {
    expect(shareLine(s(0.01))).toBe(
      'About 1 of every 100 students counted here are in a grade group where the State hid a town’s count.',
    );
    expect(shareLine(s(0.005))).toMatch(/^About 1 of every 100 students /);
  });

  it('says “Fewer than 1 of every 100” for a share that rounds to 0, never a null or “0 of every 100”', () => {
    const line = shareLine(s(0.003));
    expect(line).toBe(
      'Fewer than 1 of every 100 students counted here are in a grade group where the State hid a town’s count.',
    );
    expect(shareLine(s(0.0049))).toMatch(/^Fewer than 1 of every 100 /);
    expect(shareLine(s(0.0001))).not.toBeNull();
    expect(line).not.toMatch(/\b0 of every/);
  });

  it('is built from the share, not a fixed number', () => {
    const ns = [3, 17, 42, 88].map((n) => shareLine(s(n / 100))!);
    expect(ns.map((l) => /^About (\d+) /.exec(l)![1])).toEqual(['3', '17', '42', '88']);
  });
});

// ---------------------------------------------------------------- result notice

describe('resultNotice', () => {
  const ll = (entity: string, fy = 2026, band: LowerLimitCount['band'] = 'kindergarten_through_5'): LowerLimitCount => ({
    entity,
    fiscal_year: fy,
    band,
    value: 30,
  });

  it('is null for an empty list', () => {
    expect(resultNotice([])).toBeNull();
  });

  it('reads singular for one count in one district', () => {
    expect(resultNotice([ll('ud/a-1')])).toBe(
      'These rates use the lowest possible student counts for 1 count in 1 district. The real counts are higher. More students means a lower rate and less spending for each weighted student. So the real rates are probably lower than these, or the same, if every other box is right.',
    );
  });

  it('reads plural for two counts in one district, and for many in many', () => {
    expect(resultNotice([ll('ud/a-1', 2025), ll('ud/a-1', 2026)])).toMatch(/for 2 counts in 1 district\./);
    const many = [
      ll('ud/a-1', 2025),
      ll('ud/a-1', 2026),
      ll('ud/b-2', 2025, 'grades_6_through_8'),
      ll('ud/b-2', 2026, 'grades_6_through_8'),
      ll('ud/c-3', 2026),
    ];
    expect(resultNotice(many)).toMatch(/for 5 counts in 3 districts\./);
  });

  it('reads one count in each of two districts as “2 counts in 2 districts”', () => {
    expect(resultNotice([ll('ud/a-1'), ll('ud/b-2')])).toMatch(/for 2 counts in 2 districts\./);
  });

  it('takes N from the list length and M from its distinct entities', () => {
    const list = [ll('x', 2025), ll('x', 2026), ll('y', 2025), ll('y', 2026), ll('y', 2026, 'grades_9_through_12'), ll('z')];
    expect(resultNotice(list)).toContain('for 6 counts in 3 districts.');
    expect(resultNotice(list.slice(0, 2))).toContain('for 2 counts in 1 district.');
  });
});

// ---------------------------------------------------------------- check line

describe('checkLine', () => {
  it('names the hidden counts, the grade groups in the engine’s order, and both years', () => {
    const d = limited('ud/a-1', [
      year(2025, { grades_9_through_12: withheld(12), kindergarten_through_5: withheld(30), prekindergarten: published(3) }),
      year(2026, { grades_9_through_12: withheld(12), kindergarten_through_5: withheld(30), prekindergarten: published(3) }),
    ], 'Addison Central');
    expect(checkLine(d, dataOf(d))).toBe(
      'Addison Central: the State hid 4 of its student counts (kindergarten through grade five and grades nine through 12; FY2025 and FY2026). We used the lowest they could be.',
    );
  });

  it('lists three or more grade groups with commas, in the order prekindergarten, K-5, 6-8, 9-12', () => {
    const d = limited('ud/a-1', [
      year(2025, { grades_9_through_12: withheld(1), grades_6_through_8: withheld(2), prekindergarten: withheld(3) }),
      year(2026, { grades_9_through_12: withheld(1), grades_6_through_8: withheld(2), prekindergarten: withheld(3) }),
    ], 'Wells');
    expect(checkLine(d, dataOf(d))).toContain(
      '(prekindergarten, grades six through eight and grades nine through 12; FY2025 and FY2026)',
    );
  });

  it('says “1 of its student counts” for one hidden count', () => {
    const d = limited('ud/a-1', [
      year(2025, {}),
      year(2026, { kindergarten_through_5: withheld(30) }),
    ], 'Wells');
    expect(checkLine(d, dataOf(d))).toBe(
      'Wells: the State hid 1 of its student counts (kindergarten through grade five; FY2025 and FY2026). We used the lowest they could be.',
    );
  });

  it('uses the two latest years up to the fiscal year', () => {
    const d = limited('ud/a-1', [
      year(2024, { prekindergarten: withheld(9) }),
      year(2025, { kindergarten_through_5: withheld(30) }),
      year(2026, { kindergarten_through_5: withheld(30) }),
      year(2027, { grades_9_through_12: withheld(30) }),
    ], 'Wells');
    expect(checkLine(d, dataOf(d))).toBe(
      'Wells: the State hid 2 of its student counts (kindergarten through grade five; FY2025 and FY2026). We used the lowest they could be.',
    );
  });

  it('is null for a district with nothing hidden, and for one the mode cannot use', () => {
    expect(checkLine(B, dataOf(B))).toBeNull();
    const stuck = district('ud/stuck-3', {
      adm_years: [year(2026, { kindergarten_through_5: withheld(0) })],
      blockers: [`Average daily membership for kindergarten_through_5 in 2026 ${WITHHELD_END}`],
      lower_limit_ok: false,
    });
    expect(checkLine(stuck, dataOf(stuck))).toBeNull();
  });
});

// ---------------------------------------------------------------- lowerNotice

describe('lowerNotice', () => {
  const ll = (entity: string, fy = 2026): LowerLimitCount => ({ entity, fiscal_year: fy, band: 'kindergarten_through_5', value: 30 });
  const data = dataOf(A, B);

  it('is null when the engine used no lower limit', () => {
    expect(lowerNotice({ lowerLimits: [] }, ['ud/a-1', 'ud/b-2'], data)).toBeNull();
  });

  it('gives the notice and the share line for a non-empty list', () => {
    const out = lowerNotice({ lowerLimits: [ll('ud/a-1', 2025), ll('ud/a-1', 2026)] }, ['ud/a-1', 'ud/b-2'], data)!;
    expect(out.text).toBe(resultNotice([ll('ud/a-1', 2025), ll('ud/a-1', 2026)]));
    // 60 hidden of 400 -> 15.
    expect(out.share).toBe(
      'About 15 of every 100 students counted here are in a grade group where the State hid a town’s count.',
    );
  });

  it('has a null share when none of the picks has a hidden count', () => {
    const out = lowerNotice({ lowerLimits: [ll('ud/a-1')] }, ['ud/b-2'], data)!;
    expect(out.text).toContain('for 1 count in 1 district.');
    expect(out.share).toBeNull();
  });

  it('has a null share when no pick is usable', () => {
    const out = lowerNotice({ lowerLimits: [ll('ud/a-1')] }, [], data)!;
    expect(out.share).toBeNull();
  });
});

// ---------------------------------------------------------------- copy scan

describe('the words', () => {
  const FORBIDDEN = ['saving', 'savings', 'cheaper', 'better', 'worse', 'best', 'worst', 'good', 'bad', 'should', 'recommend'];

  const strings = (): Array<[string, string]> => {
    const row = { ready: 12, total: 20, lower: 3 };
    const out: Array<[string, string]> = [];
    for (const [k, v] of Object.entries(COPY)) {
      out.push([`COPY.${k}`, typeof v === 'function' ? (v as (r: typeof row) => string)(row) : (v as string)]);
    }
    out.push(['shareLine 64', shareLine({ share: 0.636, hidden: 4, counts: 24 })!]);
    out.push(['shareLine 1', shareLine({ share: 0.01, hidden: 4, counts: 24 })!]);
    out.push(['shareLine <1', shareLine({ share: 0.003, hidden: 1, counts: 24 })!]);
    const one: LowerLimitCount = { entity: 'ud/a-1', fiscal_year: 2026, band: 'kindergarten_through_5', value: 30 };
    out.push(['resultNotice 1', resultNotice([one])!]);
    out.push(['resultNotice 2', resultNotice([one, { ...one, entity: 'ud/b-2' }])!]);
    const d = limited('ud/a-1', A.adm_years!, 'Addison Central');
    out.push(['checkLine', checkLine(d, dataOf(d))!]);
    return out;
  };

  it('has every string in COPY as a non-empty string once called', () => {
    const keys = Object.keys(COPY).sort();
    expect(keys).toEqual(
      ['glossary', 'linkNote', 'meaningMore', 'pickerHint', 'startCount', 'statusLine', 'switchHelp', 'switchLabel', 'tag'].sort(),
    );
    for (const [name, text] of strings()) expect(text.length, name).toBeGreaterThan(0);
  });

  it('uses the exact strings, with the curly apostrophe', () => {
    expect(COPY.switchLabel).toBe('Use the lowest student counts the State’s numbers allow');
    expect(COPY.switchHelp).toBe(
      'The State hides a town’s student count when it covers 10 students or fewer. It still publishes the other towns. We add up the counts that are published. The real count is at least that much, and may be more.',
    );
    expect(COPY.statusLine).toBe('Using the lowest possible student counts. You can change this on step 1.');
    expect(COPY.tag).toBe('Lowest counts');
    expect(COPY.pickerHint).toBe('You can use its lowest counts: turn that on at step 1.');
    expect(COPY.meaningMore).toBe(
      'With the switch on, we use the lowest count the State’s published numbers allow. The real count is higher.',
    );
    expect(COPY.startCount({ ready: 12, total: 20, lower: 3 })).toBe('12 of 20 can run, 3 with lowest counts');
    expect(COPY.linkNote).toBe('Student counts: the lowest the State’s numbers allow, because the sharer turned that on.');
    expect(COPY.glossary).toBe(
      '**Lower limit.** The least a number could be. When the State hides a small count to protect students’ privacy, we add up the counts it did publish. The real count is at least that much, and may be more.',
    );
  });

  it('has no straight apostrophe in any public string', () => {
    for (const [name, text] of strings()) expect(text, name).not.toContain("'");
  });

  it('contains none of the forbidden words', () => {
    for (const [name, text] of strings()) {
      for (const word of FORBIDDEN) {
        expect(new RegExp(`\\b${word}\\b`, 'i').test(text), `${name} has “${word}”`).toBe(false);
      }
    }
  });

  it('keeps every sentence to 30 words or fewer', () => {
    for (const [name, text] of strings()) {
      const sentences = text.split(/(?<=[.!?])\s+/).filter((x) => x.trim() !== '');
      for (const sentence of sentences) {
        const words = sentence.replace(/\*\*/g, '').split(/\s+/).filter(Boolean);
        expect(words.length, `${name}: “${sentence}”`).toBeLessThanOrEqual(30);
      }
    }
  });
});
