import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import type { DistrictCopy, TownCopy } from './ltwadm-copy.ts';
import { LEAD, NO_FIGURE_NOTE, spendingLineNote, centsPer100, countCell, displayRates, districtComparison, districtRateRange, rateFlag, townLine } from './ltwadm-copy.ts';

type TownCorrection = TownCopy & { entity: string };
type DistrictCorrection = DistrictCopy & { entity: string };
interface LtwadmCorrection {
  statewide: { pct_change: number | null };
  towns: TownCorrection[];
  districts: DistrictCorrection[];
}

const STATE = -0.2332494319047449;

function town(over: Partial<TownCorrection>): TownCorrection {
  return { entity: 'town/x', published_billed: 1, change: 0, billed_gap: 0, rebuild_off: false, blended: false, ...over };
}

function district(over: Partial<DistrictCorrection>): DistrictCorrection {
  return { entity: 'ud/x', pct_change: 0, reason: null, ...over };
}

const pownal = town({ entity: 'town/pownal', change: 0.018521971194449982 });
const bristol = town({ entity: 'town/bristol', change: -0.002476760758469476 });
const addison = district({ entity: 'ud/addison-central-55', pct_change: -4.854184893554967 });

describe('centsPer100', () => {
  it('turns dollars per $100 into cents with one decimal', () => {
    expect(centsPer100(0.018521971194449982)).toBe('1.9');
    expect(centsPer100(-0.002476760758469476)).toBe('0.2');
  });
});

describe('townLine', () => {
  it('Pownal: names FY2026, says may have, and gives 1.9 cents per $100', () => {
    const s = townLine(pownal, STATE)!;
    expect(s).toContain('FY2026');
    expect(s).toContain('may have');
    expect(s).toContain('about 1.9 cents per $100');
    expect(s).toContain('higher');
    expect(s).not.toMatch(/https?:|<a /);
  });

  it('Bristol: says the rate would have been lower', () => {
    const s = townLine(bristol, STATE)!;
    expect(s).toContain('lower');
    expect(s).toContain('about 0.2 cents per $100');
  });

  it('a town with no figure returns null', () => {
    expect(townLine(town({ change: null }), STATE)).toBeNull();
  });

  it('a change under a twentieth of a cent says about the same', () => {
    const s = townLine(town({ change: 0.0003 }), STATE)!;
    expect(s).toContain('about the same');
    expect(s).not.toContain('0.0 cents');
  });

  it('never says overcharged', () => {
    expect(townLine(pownal, STATE)!.toLowerCase()).not.toContain('overcharg');
  });

  it('names both groups and says one year against two, never "pupil counts"', () => {
    for (const s of [townLine(pownal, STATE)!, LEAD]) {
      expect(s).toContain('low-income families');
      expect(s).toContain('English learners');
      expect(s).toContain('one year');
      expect(s).toContain('average two years');
      expect(s).not.toContain('pupil counts');
    }
  });
});

describe('districtComparison', () => {
  it('Addison Central: went down more than the state', () => {
    const s = districtComparison(addison, STATE);
    expect(s).toMatch(/gone down 4\.85%.*more than the state's 0\.23%/);
  });

  it('down less than the state', () => {
    expect(districtComparison(district({ pct_change: -0.1 }), STATE)).toMatch(/gone down 0\.10%.*less than the state's 0\.23%/);
  });

  it('up while the state goes down', () => {
    expect(districtComparison(district({ pct_change: 1.2 }), STATE)).toMatch(/gone up 1\.20%.*state's would have gone down 0\.23%/);
  });

  it('same figure as the state', () => {
    expect(districtComparison(district({ pct_change: -0.23 }), STATE)).toContain('about the same as the state');
  });

  it('null statewide: says the comparison is not available, never 0', () => {
    const s = districtComparison(addison, null);
    expect(s).toContain("can't compare");
    expect(s).toContain('4.85%');
    expect(s).not.toContain('0.00');
  });

  it('district with no figure says so and gives the reason', () => {
    const s = districtComparison(district({ pct_change: null, reason: 'Our rebuild is off.' }), STATE);
    expect(s).toContain("can't check");
    expect(s).toContain('Our rebuild is off.');
  });
});

describe('rateFlag', () => {
  it('flags only rows where the rebuild is off, naming the gap', () => {
    expect(rateFlag(town({ rebuild_off: false }))).toBeNull();
    const s = rateFlag(town({ rebuild_off: true, billed_gap: 0.0013 }))!;
    expect(s).toContain('off by $0.0013 per $100');
    expect(s).toContain('change is still shown');
  });

  it('a gap that rounds to $0.0000 or $0.0001 says "less than $0.0002 per $100", never a minus one', () => {
    for (const g of [-0.0001, 0.0001, 0.00004, -0.00012]) {
      const s = rateFlag(town({ rebuild_off: true, billed_gap: g }))!;
      expect(s, String(g)).toContain('off by less than $0.0002 per $100');
      expect(s).not.toContain('−$0.0001');
    }
    expect(rateFlag(town({ rebuild_off: true, billed_gap: -0.0013 }))).toContain('off by −$0.0013 per $100');
  });
});

describe('NO_FIGURE_NOTE', () => {
  it('credits AOE and its guide, never "the law"', () => {
    expect(NO_FIGURE_NOTE).toContain('AOE counts unorganized towns and gores on one year of students, not two');
    expect(NO_FIGURE_NOTE).toContain('guide');
    expect(NO_FIGURE_NOTE).not.toMatch(/the law/i);
  });
});

describe('spendingLineNote', () => {
  it('says gone over, dropped under, or nothing', () => {
    expect(spendingLineNote(district({ over_threshold_as_administered: false, over_threshold_two_year: true }))).toBe(
      'With the two-year count this district would have gone over the spending line.',
    );
    expect(spendingLineNote(district({ over_threshold_as_administered: true, over_threshold_two_year: false }))).toBe(
      'With the two-year count this district would have dropped under the spending line.',
    );
    expect(spendingLineNote(district({ over_threshold_as_administered: true, over_threshold_two_year: true }))).toBeNull();
    expect(spendingLineNote(district({ over_threshold_as_administered: false, over_threshold_two_year: false }))).toBeNull();
    expect(spendingLineNote(district({ over_threshold_as_administered: true, over_threshold_two_year: null }))).toBeNull();
    expect(spendingLineNote(district({}))).toBeNull();
  });
});

describe('districtRateRange', () => {
  it('gives the low and high town change, in cents', () => {
    const s = districtRateRange([bristol, pownal])!;
    expect(s).toContain('may have');
    expect(s).toContain('0.2 cents lower');
    expect(s).toContain('1.9 cents higher');
  });
  it('is null when no town has a figure', () => {
    expect(districtRateRange([town({ change: null })])).toBeNull();
  });
});

const file = new URL('../generated/ltwadm-correction.json', import.meta.url);
describe.skipIf(!existsSync(file))('pins against the generated data', () => {
  const data = (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null) as LtwadmCorrection;
  it('Pownal, Bristol and Addison Central reproduce the brief', () => {
    const p = data.towns.find((t) => t.entity === 'town/pownal')!;
    const b = data.towns.find((t) => t.entity === 'town/bristol')!;
    const a = data.districts.find((d) => d.entity === 'ud/addison-central-55')!;
    // Re-pinned for the State's rounding (0.01852 and "about 1.9 cents" before).
    expect(p.change!).toBeCloseTo(0.018474, 6);
    expect(townLine(p, data.statewide.pct_change!)).toContain('about 1.8 cents per $100');
    expect(b.change!).toBeLessThan(0);
    expect(a.pct_change!).toBeCloseTo(-4.85, 2);
    expect(data.statewide.pct_change!).toBeCloseTo(-0.23, 2);
  });
});

describe.skipIf(!existsSync(file))('fix round 1, against the generated data', () => {
  const data = (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null) as LtwadmCorrection;
  const cents = (s: string) => Math.round(Number(s.replace('−', '-').replace('+', '').replace('$', '')) * 1e4);

  it('on every row with a figure, shown published + shown change = shown two-year, exactly', () => {
    const rows = data.towns.filter((t) => t.change !== null);
    expect(rows.length).toBeGreaterThan(200);
    for (const t of rows) {
      const r = displayRates(t)!;
      expect(cents(r.published) + cents(r.change), t.entity).toBe(cents(r.two_year));
    }
  });

  it('Canaan: shown 1.6809 + 0.0061 = 1.6870, not the model-chain rate', () => {
    const r = displayRates(data.towns.find((t) => t.entity === 'town/canaan')!)!;
    expect(r).toMatchObject({ published: '$1.6809', change: '+$0.0061', two_year: '$1.6870' });
  });

  it('Canaan: the flag names the billed gap to 4 dp', () => {
    const t = data.towns.find((t) => t.entity === 'town/canaan')! as TownCorrection & { billed_gap: number };
    expect(t.billed_gap).toBeCloseTo(0.0244, 4);
    expect(rateFlag(t)).toContain('$0.0244');
    expect(rateFlag(t)).not.toContain('$0.0300');
  });

  it('no row without a figure shows a percentage in its count cell', () => {
    const none = data.towns.filter((t) => t.change === null);
    expect(none.length).toBe(9);
    for (const t of none) expect(countCell(t, 33.77), t.entity).toBe('—');
  });
});

describe('displayRates and countCell', () => {
  it('returns null with no change', () => {
    expect(displayRates(town({ change: null }))).toBeNull();
  });
  it('count cell: blended says two districts; otherwise a signed percent', () => {
    expect(countCell({ change: 0.01, blended: true }, -4)).toBe('two districts');
    expect(countCell({ change: 0.01, blended: false }, -4.854)).toBe('−4.85%');
    expect(countCell({ change: 0.01, blended: false }, null)).toBe('—');
  });
});
