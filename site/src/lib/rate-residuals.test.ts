import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { RATE_RESIDUALS, residualFor } from './rate-residuals.ts';

const root = resolve(import.meta.dirname, '../../..');

function registrySlugs(): Set<string> {
  const out = new Set<string>();
  for (const f of ['town', 'ud', 'sd', 'independent', 'academy']) {
    const path = resolve(root, `registry/entities/${f}.json`);
    if (!existsSync(path)) continue;
    for (const r of JSON.parse(readFileSync(path, 'utf8')).records) out.add(r.slug);
  }
  return out;
}

describe('RATE_RESIDUALS', () => {
  it('has exactly the five real residuals and each exists in the registry', () => {
    const keys = Object.keys(RATE_RESIDUALS);
    expect(keys.sort()).toEqual([
      'town/buels-gore',
      'town/canaan',
      'town/hartford',
      'town/norwich',
      'ud/mountain-views',
    ]);
    const known = registrySlugs();
    for (const k of keys) expect(known.has(k), k).toBe(true);
  });

  it('has none of the six district keys that were a join error (docs/law-and-aoe-audit/tax-findings.md TAX-4)', () => {
    for (const k of [
      'ud/west-river-valley-union-education-district-b-72',
      'ud/north-country-union-high',
      'ud/mountain-view-union-elementary-94',
      'ud/bellows-falls-union-high-27',
      'ud/mount-anthony-union-high-14',
      'ud/lamoille-north-modified-b-058',
    ]) {
      expect(Object.hasOwn(RATE_RESIDUALS, k), k).toBe(false);
      expect(residualFor(k), k).toBeNull();
    }
  });

  it('is still described by the town-level table in docs/act-127-transition.md', () => {
    // The doc's table was redone at town level (the district-level rows were a join error), so its
    // rows no longer match these 11 keys one for one. The site list is a follow-up (docs/follow-ups.md).
    const text = readFileSync(resolve(root, 'docs/act-127-transition.md'), 'utf8');
    expect(text).toContain('| Towns | Chain | Published | Why, as far as is known |');
  });

  it('has plain reasons without semicolons', () => {
    for (const v of Object.values(RATE_RESIDUALS)) {
      expect(v.length).toBeGreaterThan(20);
      expect(v).not.toContain(';');
    }
  });
});

describe('residual wording', () => {
  it('says what lower or higher is compared to, and never leans on the page showing our math', () => {
    for (const [k, v] of Object.entries(RATE_RESIDUALS)) {
      if (k === 'town/buels-gore') continue;
      expect(v, k).toMatch(/^The State's published rate for .+ is (lower|higher) than what this site's math gets/);
      expect(v, k).not.toMatch(/This page's math|rate change at all/);
    }
  });
  it('is one sentence each', () => {
    for (const [k, v] of Object.entries(RATE_RESIDUALS)) {
      expect(v.match(/\.(\s|$)/g)?.length ?? 0, k).toBe(1);
    }
  });
});

describe('reworded notes', () => {
  it("says Canaan's gap likely fits about $258 per pupil of spending left out (TAX-3)", () => {
    expect(RATE_RESIDUALS['town/canaan']).toBe(
      "The State's published rate for Canaan is lower than what this site's math gets, and the gap likely fits about $258 per pupil of spending left out, such as a bond or other cost not counted here.",
    );
  });
  it("says Mountain Views' gap likely fits about $687 per pupil of spending left out (TAX-3)", () => {
    expect(RATE_RESIDUALS['ud/mountain-views']).toBe(
      "The State's published rate for Mountain Views is lower than what this site's math gets, and the gap likely fits about $687 per pupil of spending left out, such as a bond or other cost not counted here.",
    );
  });
  it('says the law sets the Buels Gore spending adjustment at one, not its school rate (16 V.S.A. § 4031)', () => {
    expect(RATE_RESIDUALS['town/buels-gore']).toBe(
      "Buels Gore is an unorganized gore, a place with no town government, and State law sets its spending adjustment (one part of the school tax math) at one, which this site's math does not have yet.",
    );
  });
  it('leaves Norwich and Hartford as they were', () => {
    const was = "which may be from a bond or other cost not counted here";
    expect(RATE_RESIDUALS['town/norwich']).toBe(`The State's published rate for Norwich is lower than what this site's math gets, ${was}.`);
    expect(RATE_RESIDUALS['town/hartford']).toBe(`The State's published rate for Hartford is lower than what this site's math gets, ${was}.`);
  });
});

describe('residualFor', () => {
  it('returns a reason for Norwich and Hartford', () => {
    expect(residualFor('town/norwich')).toEqual(expect.any(String));
    expect(residualFor('town/hartford')).toEqual(expect.any(String));
  });
  it('returns null for Milton and for null', () => {
    expect(residualFor('town/milton')).toBeNull();
    expect(residualFor(null)).toBeNull();
  });
});
