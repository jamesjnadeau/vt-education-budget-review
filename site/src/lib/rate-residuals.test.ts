import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  RESIDUAL_CAUSES,
  causePredictsStateLower,
  causeSentence,
  differsFromPublished,
  districtPointerText,
  PUBLISHED_RATE_GAP,
  rateResiduals,
  residualNoteText,
  type RateResidual,
  type ResidualCause,
} from './rate-residuals.ts';

/**
 * The rate notes on /my/ (docs/superpowers/specs/2026-12-20-rate-residual-notes-design.md):
 * the gap is worked out from this site's math and the Tax table; only the cause is kept
 * by hand. These tests use fixtures; rate-residuals.real.test.ts reads the real build.
 */

const root = resolve(import.meta.dirname, '../../..');

const EXCLUSION: ResidualCause = { kind: 'exclusion', finding: 'TAX-3' };
const GORE: ResidualCause = { kind: 'gore', finding: 'TAX-13' };
const MUSD: ResidualCause = { kind: 'modified_union', finding: 'TAX-5', district: 'Lamoille North' };

const EXCLUSION_TEXT =
  'The State may leave some costs, like paying back a loan for a school building, out of the extra charge for high spending. ' +
  'We don’t have those amounts yet, so this site’s math still counts them.';

const residual = (over: Partial<RateResidual>): RateResidual => ({
  town: 'town/x',
  name: 'X',
  published: 1.5,
  ours: 1.6,
  cause: EXCLUSION,
  ...over,
});

function registryTowns(): Set<string> {
  const path = resolve(root, 'registry/entities/town.json');
  if (!existsSync(path)) return new Set();
  return new Set(JSON.parse(readFileSync(path, 'utf8')).records.map((r: { slug: string }) => r.slug));
}

describe('residualNoteText', () => {
  it('says the State’s rate, this site’s rate and which is higher, then the cause', () => {
    expect(residualNoteText(residual({ name: 'Hartford', published: 1.259, ours: 1.2679, cause: EXCLUSION }))).toBe(
      `The State’s rate for Hartford is $1.2590. This site’s math gets $1.2679, which is higher. ${EXCLUSION_TEXT}`,
    );
  });

  it('says lower when this site’s rate is lower', () => {
    expect(residualNoteText(residual({ name: 'Eden', published: 1.6, ours: 1.5, cause: MUSD }))).toBe(
      'The State’s rate for Eden is $1.6000. This site’s math gets $1.5000, which is lower. ' +
        'Eden is in Lamoille North, a modified union school district. The State charges one rate to all the towns in it. ' +
        'This site’s math works out each town on its own.',
    );
  });

  it('gives the gore sentence with the law’s section', () => {
    expect(residualNoteText(residual({ name: 'Buels Gore', published: 0.7146, ours: 1.3123, cause: GORE }))).toBe(
      'The State’s rate for Buels Gore is $0.7146. This site’s math gets $1.3123, which is higher. ' +
        'Buels Gore is an unorganized gore, a place with no town government. ' +
        'State law (16 V.S.A. § 4031) sets one part of its school tax math, the spending adjustment, at one. ' +
        'This site’s math does not have that rule yet.',
    );
  });

  it('gives no note for a gap with no cause', () => {
    expect(residualNoteText(residual({ cause: null }))).toBeNull();
  });
});

describe('districtPointerText', () => {
  it('says 1 town and its page, or n towns and each town’s page', () => {
    expect(districtPointerText(1)).toBe(
      'The State’s rate for 1 town in this district is not what this site’s math gets. Its page says why.',
    );
    expect(districtPointerText(7)).toBe(
      'The State’s rate for 7 towns in this district is not what this site’s math gets. Each town’s page says why.',
    );
    expect(districtPointerText(0)).toBeNull();
  });
});

describe('differsFromPublished', () => {
  it('flags a gap above 0.0005 and not one at 0.0005 or 0.0001', () => {
    expect(PUBLISHED_RATE_GAP).toBe(0.0005);
    expect(differsFromPublished(1.5005, 1.5)).toBe(false);
    expect(differsFromPublished(1.4999, 1.5)).toBe(false);
    expect(differsFromPublished(1.5006, 1.5)).toBe(true);
    expect(differsFromPublished(1.4994, 1.5)).toBe(true);
  });
});

describe('rateResiduals', () => {
  const data = {
    towns: {
      'town/a': { published_homestead_rate: 1.5 },
      'town/b': { published_homestead_rate: 1.2 },
      'town/c': { published_homestead_rate: null },
      'town/hartford': { published_homestead_rate: 1.259 },
    },
  } as never;
  const today = new Map([
    ['town/hartford', { district: 'town/hartford', billed: 1.2679 }],
    ['town/b', { district: 'ud/z', billed: 1.2003 }],
    ['town/a', { district: 'ud/z', billed: 1.4 }],
    ['town/c', { district: 'ud/z', billed: 2 }],
  ]);
  it('keeps the towns more than 0.0005 off, sorted by slug, each with its cause or null', () => {
    const got = rateResiduals(today, data, (s) => s.toUpperCase());
    expect(got).toEqual([
      { town: 'town/a', name: 'TOWN/A', published: 1.5, ours: 1.4, cause: null },
      { town: 'town/hartford', name: 'TOWN/HARTFORD', published: 1.259, ours: 1.2679, cause: RESIDUAL_CAUSES['town/hartford'] },
    ]);
  });
});

describe('RESIDUAL_CAUSES', () => {
  it('keys every cause by a town in the registry', () => {
    const known = registryTowns();
    const keys = Object.keys(RESIDUAL_CAUSES);
    expect(keys.length).toBeGreaterThan(0);
    for (const k of keys) {
      expect(k, k).toMatch(/^town\//);
      expect(known.has(k), k).toBe(true);
    }
  });

  it('has no district key, and none of the six join-error districts', () => {
    const keys = Object.keys(RESIDUAL_CAUSES);
    expect(keys.filter((k) => !k.startsWith('town/'))).toEqual([]);
    for (const k of [
      'ud/west-river-valley-union-education-district-b-72',
      'ud/north-country-union-high',
      'ud/mountain-view-union-elementary-94',
      'ud/bellows-falls-union-high-27',
      'ud/mount-anthony-union-high-14',
      'ud/lamoille-north-modified-b-058',
      'ud/mountain-views',
    ]) {
      expect(Object.hasOwn(RESIDUAL_CAUSES, k), k).toBe(false);
    }
  });

  it('says which way each cause moves the State’s rate', () => {
    expect(causePredictsStateLower(EXCLUSION)).toBe(true);
    expect(causePredictsStateLower(GORE)).toBe(true);
    expect(causePredictsStateLower(MUSD)).toBe(false);
  });
});

describe('every public sentence', () => {
  it('uses curly apostrophes and no semicolons in every sentence', () => {
    const texts = [
      causeSentence('Eden', EXCLUSION),
      causeSentence('Buels Gore', GORE),
      causeSentence('Eden', MUSD),
      districtPointerText(1)!,
      districtPointerText(7)!,
      residualNoteText(residual({ name: 'Hartford' }))!,
      residualNoteText(residual({ ours: 1.4 }))!,
    ];
    for (const t of texts) {
      expect(t, t).not.toContain("'");
      expect(t, t).not.toContain(';');
      expect(t, t).not.toMatch(/savings|wrong|right|correct|error/i);
    }
    expect(texts.join(' ')).toContain('’');
  });
});
