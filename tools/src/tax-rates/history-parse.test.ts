import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  checkRow,
  mergeReport,
  parseBaseRates,
  parseReport,
  townEntity,
} from './history-parse.ts';

// Every fixture is text cut verbatim from `pdftotext -layout` of the real report
// named in the file (rows dropped, nothing retyped).
const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string): string => readFileSync(join(here, 'fixtures', name), 'utf8');

describe('parseReport: FY2010 report (Addison county)', () => {
  const report = parseReport(
    `${fixture('fy2010-eegl-addison.txt')}\f${fixture('fy2010-rates-addison.txt')}`,
  );

  it("reads Addison's equalized education grand list as published", () => {
    const addison = report.grandList.find((r) => r.town === 'Addison');
    expect(addison).toEqual({
      county: 'Addison',
      town: 'Addison',
      parcels: 824,
      education_grand_list: 1963606,
      cla_percent: 91.98,
      cod: 11.1,
      equalized_grand_list: 2134900,
      active_tif: false,
    });
  });

  it("reads Addison's homestead and nonresidential rate from the rates table", () => {
    const addison = report.rates.find((r) => r.town === 'Addison');
    expect(addison).toMatchObject({
      county: 'Addison',
      homestead_taxes: 1768626,
      nonresidential_taxes: 1106357,
      municipal_taxes: 686842,
      homestead_rate: 1.5082,
      nonresidential_rate: 1.3988,
      municipal_rate: 0.35,
      local_agreement_rate: null,
    });
  });

  it('never reports a county total or a sub-municipal district as a town', () => {
    const names = report.rates.map((r) => r.town);
    expect(names).not.toContain('County Totals');
    expect(names).not.toContain('Bristol Police Distr');
    expect(names).toContain('Bristol');
    expect(report.grandList.map((r) => r.town)).not.toContain('County Totals');
  });

  it('keeps the county totals line so a reader can check the sums', () => {
    expect(report.totals).toContainEqual({
      table: 'grand_list',
      county: 'Addison',
      education_grand_list: 37269626,
      equalized_grand_list: 44138930,
    });
    expect(report.totals).toContainEqual({
      table: 'rates',
      county: 'Addison',
      homestead_taxes: 32651162,
      nonresidential_taxes: 24328184,
    });
  });

  it('reads the Granville and Hancock rows of the case area', () => {
    expect(report.grandList.find((r) => r.town === 'Granville')?.cla_percent).toBe(97.25);
    expect(report.grandList.find((r) => r.town === 'Hancock')?.equalized_grand_list).toBe(358270);
  });
});

describe('parseReport: the FY2007-FY2008 grand list has no parcel count', () => {
  // These two reports are page scans; the text below is the rows as read from the page image
  // (Addison FY2008: 1,881,603 / 1,781,580 = 105.61%, the identity the real figures satisfy).
  const text =
    'Equalized Education Grand List\n  Effective January 1, 2008\n  Addison\n' +
    'Town Name        Education     Education             Total Equalized\n' +
    '                Grand List       CLA       COD       Grand List\n' +
    'Addison            1,881,603    105.61    11.39      1,781,580\n' +
    'Bridport             906,068     67.97    22.16      1,332,980\n';

  it('reads a four-number row, leaving the parcel count null', () => {
    expect(parseReport(text).grandList[0]).toEqual({
      county: 'Addison',
      town: 'Addison',
      parcels: null,
      education_grand_list: 1881603,
      cla_percent: 105.61,
      cod: 11.39,
      equalized_grand_list: 1781580,
      active_tif: false,
    });
  });

  it('still reads a five-number row with its parcel count', () => {
    const five = parseReport(`${fixture('fy2010-eegl-addison.txt')}`).grandList[0];
    expect(five?.parcels).toBe(824);
  });
});

describe('parseReport: a county table that runs across a page break', () => {
  const report = parseReport(fixture('fy2010-rates-rutland-page-break.txt'));

  it('keeps the rows before and after the break in the same county', () => {
    const towns = report.rates.map((r) => `${r.county}/${r.town}`);
    expect(towns).toEqual([
      'Rutland/Rutland Town',
      'Rutland/Shrewsbury',
      'Rutland/Sudbury',
      'Rutland/Tinmouth',
      'Rutland/Wallingford',
      // the next page repeats the title but not the county line
      'Rutland/Wells',
      'Rutland/West Haven',
      'Rutland/West Rutland',
    ]);
  });

  it('reads the first row on the continuation page in full', () => {
    expect(report.rates.find((r) => r.town === 'Wells')).toMatchObject({
      homestead_taxes: 853694,
      homestead_rate: 1.2322,
      nonresidential_rate: 1.5208,
    });
  });

  it('ignores a fire district and a redevelopment authority that carry no education tax', () => {
    const names = report.rates.map((r) => r.town);
    expect(names).not.toContain('Wallingford FD 1');
    expect(names).not.toContain('Rutland Redev Author');
  });

  it('joins a name that is alone at the foot of a page to its numbers at the head of the next', () => {
    const split =
      '2009 Taxes and Tax Rates\n                      Rutland\n' +
      ' Town Name                 Taxes          Taxes            Taxes       Tax Rate      Tax Rate      Tax Rate\n' +
      'Tinmouth                   622,996        484,585          463,175      1.2907         1.2537        0.5352\n' +
      'Wallingford\n' +
      '\f2009 Taxes and Tax Rates\n' +
      '                1,857,220      1,137,377          522,274      1.2516         1.3042        0.2271\n';
    const rows = parseReport(split).rates;
    expect(rows.map((r) => r.town)).toEqual(['Tinmouth', 'Wallingford']);
    expect(rows[1]?.homestead_rate).toBe(1.2516);
  });
});

describe('parseBaseRates', () => {
  it('reads the FY2010 wording: one sentence per rate', () => {
    expect(parseBaseRates(fixture('fy2010-base-rates.txt'))).toEqual({
      homestead_rate: 0.87,
      nonresidential_rate: 1.36,
      property_yield: null,
      sentence:
        'For the tax year 2009, the base education rate of $0.87 adjusted by the district ' +
        'spending adjustment and by the town’s common level of appraisal.',
    });
  });

  it('reads "The FY13 base rates were $0.89 and $1.38, respectively"', () => {
    expect(parseBaseRates(fixture('fy2013-base-rates.txt'))).toMatchObject({
      homestead_rate: 0.89,
      nonresidential_rate: 1.38,
      property_yield: null,
    });
  });

  it('reads "The base rates were $0.87 and $1.36" when the sentence has no year in it (FY2012)', () => {
    expect(
      parseBaseRates('year 2010. The base rates\n were $0.87 and $1.36, respectively. The chart below shows'),
    ).toMatchObject({ homestead_rate: 0.87, nonresidential_rate: 1.36 });
  });

  it('keeps a base rate printed to three places', () => {
    expect(parseBaseRates(fixture('fy2016-base-rates.txt'))).toMatchObject({
      homestead_rate: 0.99,
      nonresidential_rate: 1.535,
    });
  });

  it('reads the property-yield wording from FY2017 on, where the nonresidential rate is only "unchanged"', () => {
    expect(parseBaseRates(fixture('fy2017-base-rates.txt'))).toMatchObject({
      homestead_rate: 1,
      property_yield: 9701,
      nonresidential_rate: null,
    });
  });

  it('reads a stated nonresidential rate beside the property yield (FY2019)', () => {
    expect(parseBaseRates(fixture('fy2019-base-rates.txt'))).toMatchObject({
      homestead_rate: 1,
      property_yield: 10220,
      nonresidential_rate: 1.58,
    });
  });

  it('returns null when the page states no base rate', () => {
    expect(parseBaseRates('Nothing about rates here.\n')).toBeNull();
  });
});

describe('parseReport: FY2013 report (Windsor county, Plymouth)', () => {
  const text = [
    fixture('fy2013-eegl-windsor.txt'),
    fixture('fy2013-rates-windsor.txt'),
    fixture('fy2013-effective-windsor.txt'),
  ].join('\f');
  const report = parseReport(text);

  it("reads the Tax Department's own effective rate for Plymouth", () => {
    expect(report.effective.find((r) => r.town === 'Plymouth')).toMatchObject({
      homestead: 1.0874,
      nonresidential: 1.2731,
    });
  });

  it('merges the three tables for Plymouth: billed rate, CLA as a fraction, effective rate', () => {
    const merged = mergeReport(report);
    const plymouth = merged.towns.find((t) => t.town === 'Plymouth');
    expect(plymouth).toMatchObject({
      county: 'Windsor',
      homestead_rate: 1.0608,
      nonresidential_rate: 1.2421,
      cla: 1.025,
      equalized_grand_list: 2748860,
      effective_homestead_rate: 1.0874,
      effective_nonresidential_rate: 1.2731,
    });
  });

  it('computes billed rate x CLA and finds it within rounding of the published effective rate', () => {
    // 1.0608 x 1.0250 = 1.08732; the Department prints 1.0874 because it divides taxes
    // by the equalized list before rounding the CLA. The published figure is the one kept.
    const plymouth = mergeReport(report).towns.find((t) => t.town === 'Plymouth');
    expect(plymouth?.homestead_rate_x_cla).toBe(1.0873);
    expect(plymouth?.effective_homestead_rate).toBe(1.0874);
    expect(plymouth?.published_effective_matches).toBe(true);
  });

  it("passes the report's own arithmetic checks for Plymouth", () => {
    const plymouth = mergeReport(report).towns.find((t) => t.town === 'Plymouth');
    expect(plymouth && checkRow(plymouth)).toEqual([]);
  });

  it('flags a misread digit through the taxes / rates / grand list identity', () => {
    const merged = mergeReport(report);
    const plymouth = merged.towns.find((t) => t.town === 'Plymouth');
    const bad = { ...(plymouth as NonNullable<typeof plymouth>), homestead_rate: 1.0068 };
    expect(checkRow(bad).map((p) => p.check)).toContain('taxes_over_rates_equals_grand_list');
  });

  it('flags a misread CLA through the equalized-list identity', () => {
    const plymouth = mergeReport(report).towns.find((t) => t.town === 'Plymouth');
    const bad = { ...(plymouth as NonNullable<typeof plymouth>), cla: 1.052 };
    expect(checkRow(bad).map((p) => p.check)).toContain('equalized_equals_grand_list_over_cla');
  });
});

describe('parseReport: FY2017 layout with a Local Agreement column', () => {
  const report = parseReport(`${fixture('fy2017-eegl-windsor.txt')}\f${fixture('fy2017-rates-windsor.txt')}`);

  it("reads Plymouth's rates, with the wide title and the extra column", () => {
    expect(report.rates.find((r) => r.town === 'Plymouth')).toMatchObject({
      county: 'Windsor',
      homestead_rate: 1.8082,
      nonresidential_rate: 1.5784,
      municipal_rate: 0.49,
      local_agreement_rate: 0,
    });
  });

  it('reads a small local agreement rate as a number, not as part of another column', () => {
    expect(report.rates.find((r) => r.town === 'Pomfret')?.local_agreement_rate).toBe(0.0004);
  });

  it('reads the education grand list from the indented layout', () => {
    expect(report.grandList.find((r) => r.town === 'Plymouth')).toMatchObject({
      parcels: 1173,
      education_grand_list: 2468314,
      cla_percent: 98.96,
      equalized_grand_list: 2494200,
    });
  });
});

describe('rows scrambled by the page watermark', () => {
  it('rebuilds Wallingford FY2015, where the title watermark sits on the row', () => {
    const rows = parseReport(fixture('fy2015-rates-rutland-watermark.txt')).rates;
    expect(rows.map((r) => r.town)).toEqual(['Tinmouth', 'Wallingford', 'Wells', 'West Haven']);
    expect(rows.find((r) => r.town === 'Wallingford')).toMatchObject({
      homestead_taxes: 2192105,
      nonresidential_taxes: 1315227,
      municipal_taxes: 702054,
      homestead_rate: 1.4773,
      nonresidential_rate: 1.439,
      municipal_rate: 0.2995,
    });
  });

  it('rebuilds Wallingford FY2019, where the year is glued to a figure and a rate', () => {
    const wallingford = parseReport(fixture('fy2019-rates-rutland-watermark.txt')).rates.find(
      (r) => r.town === 'Wallingford',
    );
    expect(wallingford).toMatchObject({
      homestead_taxes: 1819420,
      nonresidential_taxes: 1382609,
      municipal_taxes: 802112,
      homestead_rate: 1.3443,
      nonresidential_rate: 1.4635,
      municipal_rate: 0.3508,
      local_agreement_rate: 0.0049,
    });
  });
});

describe('towns with an active TIF district (a star in the report)', () => {
  const report = parseReport(
    `${fixture('fy2012-eegl-chittenden-tif.txt')}\f${fixture('fy2012-rates-chittenden-tif.txt')}`,
  );
  const merged = mergeReport(report);

  it('drops the star from the name and keeps it as a flag', () => {
    expect(report.grandList.find((r) => r.town === 'Burlington')?.active_tif).toBe(true);
    expect(report.grandList.find((r) => r.town === 'Bolton')?.active_tif).toBe(false);
    expect(merged.towns.map((t) => t.town)).toContain('Burlington');
    expect(merged.towns.find((t) => t.town === 'Burlington')?.active_tif).toBe(true);
  });

  it('accepts taxes that fall short of the grand list there, because TIF increment is not taxed for education', () => {
    const burlington = merged.towns.find((t) => t.town === 'Burlington');
    expect(burlington && checkRow(burlington)).toEqual([]);
  });

  it('still rejects a TIF town whose taxes exceed what its grand list can produce', () => {
    const burlington = merged.towns.find((t) => t.town === 'Burlington') as NonNullable<ReturnType<typeof mergeReport>['towns'][number]>;
    const bad = { ...burlington, homestead_taxes: burlington.homestead_taxes * 2 };
    expect(checkRow(bad).map((p) => p.check)).toContain('taxes_over_rates_equals_grand_list');
  });
});

describe('a town missing from a year', () => {
  it('is absent from the merged year, never a zero row', () => {
    // The FY2010 Addison fixture has no row for Vergennes or Waltham.
    const merged = mergeReport(
      parseReport(`${fixture('fy2010-eegl-addison.txt')}\f${fixture('fy2010-rates-addison.txt')}`),
    );
    const names = merged.towns.map((t) => t.town);
    expect(names).not.toContain('Waltham');
    expect(merged.towns.every((t) => t.homestead_rate > 0 && t.cla > 0)).toBe(true);
  });

  it('keeps a town that has a rate but no grand list row out of the output, and names it', () => {
    const rateOnly =
      '2009 Taxes and Tax Rates\n                      Addison\n' +
      'Addison                  1,768,626      1,106,357          686,842       1.5082         1.3988        0.3500\n';
    const merged = mergeReport(parseReport(rateOnly));
    expect(merged.towns).toEqual([]);
    expect(merged.incomplete).toEqual([
      { town: 'Addison', county: 'Addison', missing: ['grand_list'] },
    ]);
  });
});

describe('townEntity', () => {
  const registry = new Map([
    ['ADDISON', 'town/addison'],
    ['FERRISBURGH', 'town/ferrisburgh'],
    ['ST ALBANS CITY', 'town/st-albans-city'],
    ['ST ALBANS TOWN', 'town/st-albans-town'],
    ['RUTLAND CITY', 'town/rutland-city'],
    ['RUTLAND TOWN', 'town/rutland-town'],
    ['ENOSBURGH', 'town/enosburgh'],
    ['ESSEX JUNCTION', 'town/essex-junction'],
    ['ESSEX TOWN', 'town/essex-town'],
    ['UNDERHILL TOWN', 'town/underhill-town'],
    ['UNDERHILL ID', 'town/underhill-id'],
    ['BENNINGTON ID', 'town/bennington-id'],
    ['JERICHO', 'town/jericho'],
  ]);

  it('matches case-insensitively', () => {
    expect(townEntity('Addison', registry)).toBe('town/addison');
  });

  it('maps a report name that the registry spells differently', () => {
    expect(townEntity('Enosburg', registry)).toBe('town/enosburgh');
    expect(townEntity('Saint Albans City', registry)).toBe('town/st-albans-city');
    expect(townEntity('St. Albans Town', registry)).toBe('town/st-albans-town');
  });

  it('keeps a village or district row apart from the rest of its town', () => {
    expect(townEntity('Essex Jct.', registry)).toBe('town/essex-junction');
    expect(townEntity('Essex', registry)).toBe('town/essex-town');
    expect(townEntity('Underhill', registry)).toBe('town/underhill-town');
    expect(townEntity('Underhill ID', registry)).toBe('town/underhill-id');
    // The AOE registry records residency for Bennington through its incorporated district.
    expect(townEntity('Bennington', registry)).toBe('town/bennington-id');
  });

  it('does not fold "Jericho ID" into Jericho; the registry has no record for it', () => {
    expect(townEntity('Jericho ID', registry)).toBeNull();
    expect(townEntity('Jericho', registry)).toBe('town/jericho');
  });

  it('returns null for a name it cannot place, instead of guessing', () => {
    expect(townEntity('Atlantis', registry)).toBeNull();
  });
});
