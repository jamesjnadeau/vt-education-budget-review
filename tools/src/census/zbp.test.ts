import { describe, expect, it } from 'vitest';

import {
  extractVermontTotalRows,
  isVermontZbpName,
  parseZbpDetail,
  parseZbpTotals,
  townEstablishments,
  type SizeBands,
  type ZbpYearData,
} from './zbp.ts';

describe('parseZbpTotals', () => {
  // 1994 layout: 7 columns, CRLF, a quoted name with a comma in it.
  const OLD = [
    '"zip","name","empflag","emp","qp1","ap","est"',
    '"05056","Plymouth, VT",,113,381,1515,11',
    '"05501","Andover, MA","A",0,0,0,1',
  ].join('\r\n');

  // 2012 layout: noise flags and the city/state columns; employment withheld.
  const NEW = [
    '"zip","name","empflag","emp_nf","emp","qp1_nf","qp1","ap_nf","ap","est","city","stabbr","cty_name"',
    '"05056","PLYMOUTH, VT","C","S",0,"S",0,"H",4080,17,"PLYMOUTH","VT","WINDSOR"',
    '"03301","CONCORD, NH",,"G",100,"G",1,"G",1,40,"CONCORD","NH","MERRIMACK"',
  ].join('\n');

  it('reads the establishment count by header name in both layouts', () => {
    expect(parseZbpTotals(OLD).get('05056')).toMatchObject({ zip: '05056', establishments: 11, vermont: true });
    expect(parseZbpTotals(NEW).get('05056')).toMatchObject({ establishments: 17, vermont: true });
  });

  it('marks Vermont by the state in the name, not by the 05 prefix', () => {
    // 05501 is the Andover, Massachusetts IRS ZIP. It starts with 05 and is not Vermont.
    expect(parseZbpTotals(OLD).get('05501')?.vermont).toBe(false);
    expect(parseZbpTotals(NEW).get('03301')?.vermont).toBe(false);
    expect(isVermontZbpName('PLYMOUTH, VT')).toBe(true);
    expect(isVermontZbpName('Andover, MA')).toBe(false);
  });

  it('throws when the est column is missing', () => {
    expect(() => parseZbpTotals('"zip","name","emp"\n"05056","X, VT",1')).toThrow(/est/);
  });
});

describe('parseZbpDetail', () => {
  const HEAD_OLD = '"zip","naics","est","n1_4","n5_9","n10_19","n20_49","n50_99","n100_249","n250_499","n500_999","n1000"';
  const HEAD_NEW = '"zip","naics","est","n<5","n5_9","n10_19","n20_49","n50_99","n100_249","n250_499","n500_999","n1000"';

  it('keeps only the all-industries row and folds 20-49 and up into 20+', () => {
    const text = [
      HEAD_OLD,
      '"05056","------",17,11,3,1,1,1,0,0,0,0',
      '"05056","23----",3,3,0,0,0,0,0,0,0,0',
    ].join('\r\n');
    expect(parseZbpDetail(text).get('05056')).toEqual({
      establishments: 17,
      bands: { '1-4': 11, '5-9': 3, '10-19': 1, '20+': 2 },
    });
  });

  it('reads the n<5 header the 2017-and-later files use', () => {
    const text = [HEAD_NEW, '"05056","------",16,10,3,1,1,1,0,0,0,0'].join('\n');
    expect(parseZbpDetail(text).get('05056')?.bands['1-4']).toBe(10);
  });

  it('reads the 1994-1997 SIC layout, whose total row is "----"', () => {
    const text = [
      '"zip","sic","est","n1_4","n5_9","n10_19","n20_49","n50_99","n100_249","n250_499","n500_999","n1000"',
      '"05056","----",11,6,3,1,1,0,0,0,0,0',
      '"05056","07--",1,1,0,0,0,0,0,0,0,0',
    ].join('\r\n');
    expect(parseZbpDetail(text).get('05056')?.establishments).toBe(11);
  });

  it('derives 20+ from the total when the large classes are withheld (N), if the small ones are real', () => {
    // 473 total, 231+80+66 = 377 below 20, so 96 are 20 or more. Three of the large cells read "N".
    const text = [HEAD_NEW, '"05001","------",473,231,80,66,55,25,13,"N","N","N"'].join('\n');
    expect(parseZbpDetail(text).get('05001')?.bands).toEqual({
      '1-4': 231,
      '5-9': 80,
      '10-19': 66,
      '20+': 96,
    });
  });

  it('leaves a band as null when it cannot be known, never 0', () => {
    const text = [HEAD_NEW, '"05002","------",50,"N",10,5,3,2,0,0,0,0'].join('\n');
    const bands = parseZbpDetail(text).get('05002')?.bands;
    expect(bands?.['1-4']).toBeNull();
    expect(bands?.['5-9']).toBe(10);
    // 20+ is the large-class sum when every large cell is a number
    expect(bands?.['20+']).toBe(5);
  });

  it('a ZIP with no all-industries row is absent', () => {
    const text = [HEAD_OLD, '"05056","23----",3,3,0,0,0,0,0,0,0,0'].join('\n');
    expect(parseZbpDetail(text).has('05056')).toBe(false);
  });
});

describe('extractVermontTotalRows', () => {
  it('keeps the header, then the all-industries row of each wanted ZIP, byte for byte', () => {
    const head = '"zip","naics","est","n<5","n5_9","n10_19","n20_49","n50_99","n100_249","n250_499","n500_999","n1000"';
    const body = Buffer.from(
      [
        head,
        '"01001","------",473,231,80,66,55,25,13,"N","N","N"',
        '"05056","------",17,11,3,1,1,1,0,0,0,0',
        '"05056","23----",3,3,0,0,0,0,0,0,0,0',
        '"05501","------",1,1,0,0,0,0,0,0,0,0',
      ].join('\r\n') + '\r\n',
    );
    const out = extractVermontTotalRows(body, new Set(['05056']));
    expect(out).toBe(`${head}\n"05056","------",17,11,3,1,1,1,0,0,0,0\n`);
  });
});

describe('townEstablishments', () => {
  const sizes = (a: number | null, b: number | null, c: number | null, d: number | null): SizeBands => ({
    '1-4': a,
    '5-9': b,
    '10-19': c,
    '20+': d,
  });

  const year: ZbpYearData = {
    totals: new Map([
      ['05001', 20],
      ['05002', 8],
    ]),
    sizes: new Map([
      ['05001', sizes(10, 6, 3, 1)],
      ['05002', sizes(5, 2, 1, 0)],
    ]),
  };

  it('sums the included ZIPs and lists them', () => {
    expect(townEstablishments(['05001', '05002'], 2010, year)).toEqual({
      establishments: 28,
      by_size: sizes(15, 8, 4, 1),
      zips: ['05001', '05002'],
      gap_reason: null,
      by_size_gap_reason: null,
    });
  });

  it('a year with no row for an included ZIP is a gap, not 0', () => {
    const y: ZbpYearData = { totals: new Map([['05001', 20]]), sizes: year.sizes };
    const out = townEstablishments(['05001', '05002'], 2017, y);
    expect(out.establishments).toBeNull();
    expect(out.by_size).toBeNull();
    expect(out.establishments).not.toBe(0);
    expect(out.gap_reason).toMatch(/05002/);
    expect(out.zips).toEqual(['05001', '05002']);
  });

  it('a whole year with no file is a gap', () => {
    const out = townEstablishments(['05001'], 2024, undefined);
    expect(out.establishments).toBeNull();
    expect(out.gap_reason).toMatch(/2024/);
  });

  it('a town with no included ZIP has a gap, with the reason stated', () => {
    const out = townEstablishments([], 2010, year);
    expect(out.establishments).toBeNull();
    expect(out.zips).toEqual([]);
    expect(out.gap_reason).toMatch(/80 percent/);
  });

  it('keeps the total when only the size breakdown is missing, and says so', () => {
    const y: ZbpYearData = { totals: year.totals, sizes: new Map([['05001', sizes(10, 6, 3, 1)]]) };
    const out = townEstablishments(['05001', '05002'], 2010, y);
    expect(out.establishments).toBe(28);
    expect(out.by_size).toBeNull();
    expect(out.by_size_gap_reason).toMatch(/05002/);
  });

  it('a size band that is unknown for any ZIP is unknown for the town', () => {
    const y: ZbpYearData = {
      totals: year.totals,
      sizes: new Map([
        ['05001', { '1-4': null, '5-9': 6, '10-19': 3, '20+': 1 }],
        ['05002', sizes(5, 2, 1, 0)],
      ]),
    };
    expect(townEstablishments(['05001', '05002'], 2010, y).by_size).toEqual(sizes(null, 8, 4, 1));
  });
});
