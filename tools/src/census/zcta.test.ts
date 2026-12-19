import { describe, expect, it } from 'vitest';

import {
  MIN_ZIP_SHARE,
  assignZipsToTowns,
  parseRelationship,
  zctaToTown,
  type RelationshipRow,
} from './zcta.ts';

const HEADER = [
  'OID_ZCTA5_20',
  'GEOID_ZCTA5_20',
  'NAMELSAD_ZCTA5_20',
  'AREALAND_ZCTA5_20',
  'AREAWATER_ZCTA5_20',
  'MTFCC_ZCTA5_20',
  'CLASSFP_ZCTA5_20',
  'FUNCSTAT_ZCTA5_20',
  'OID_COUSUB_20',
  'GEOID_COUSUB_20',
  'NAMELSAD_COUSUB_20',
  'AREALAND_COUSUB_20',
  'AREAWATER_COUSUB_20',
  'MTFCC_COUSUB_20',
  'CLASSFP_COUSUB_20',
  'FUNCSTAT_COUSUB_20',
  'AREALAND_PART',
  'AREAWATER_PART',
].join('|');

function line(zcta: string, zctaLand: number, geoid: string, name: string, townLand: number, part: number) {
  return `1|${zcta}|ZCTA5 ${zcta}|${zctaLand}|0|G6350|B5|S|2|${geoid}|${name}|${townLand}|0|G4040|T1|A|${part}|0`;
}

// The real file starts with a UTF-8 byte-order mark. These lines are real rows.
const TEXT = [
  `﻿${HEADER}`,
  // a cousub with no ZCTA (blank ZCTA columns) -- not Vermont and not a ZIP
  '||||||||27690114112821|0100390207|Bay Minette CCD|1338311058|27517354|G4040|Z5|S|50640603|11861955',
  line('05056', 104735313, '5002756050', 'Plymouth town', 125114880, 104735313),
  line('05035', 105678129, '5002756050', 'Plymouth town', 125114880, 5117851),
  // a New Hampshire ZIP that spills a sliver into Norwich, Vermont
  line('03755', 100000000, '5002753525', 'Norwich town', 80000000, 300000),
  // a New Hampshire row that must not be read at all
  line('03301', 1000, '3301312345', 'Concord city', 1000, 1000),
].join('\n');

describe('parseRelationship', () => {
  it('strips the byte-order mark, keeps Vermont rows only and finds columns by name', () => {
    const rows = parseRelationship(TEXT);
    expect(rows.map((r) => `${r.zcta}>${r.cousubGeoid}`)).toEqual([
      '05056>5002756050',
      '05035>5002756050',
      '03755>5002753525',
    ]);
    expect(rows[0]).toMatchObject({
      zctaLandM2: 104735313,
      cousubName: 'Plymouth town',
      cousubLandM2: 125114880,
      partLandM2: 104735313,
    });
  });

  it('refuses a file whose columns moved, rather than reading land as water', () => {
    expect(() => parseRelationship(TEXT.replace('AREALAND_PART', 'AREAWATER_X'))).toThrow(/AREALAND_PART/);
  });
});

const row = (zcta: string, zctaLand: number, geoid: string, name: string, part: number): RelationshipRow => ({
  zcta,
  zctaLandM2: zctaLand,
  cousubGeoid: geoid,
  cousubName: name,
  cousubLandM2: 1_000_000,
  partLandM2: part,
});

const entities = new Map<string, string | null>([
  ['5000000001', 'town/alpha'],
  ['5000000002', 'town/beta'],
  ['5000000003', 'town/gamma'],
  ['5000000004', null], // a grant with no registry town
]);

describe('zctaToTown', () => {
  it('records each town the ZIP touches with its share of the ZIP\'s land area', () => {
    const m = zctaToTown(
      [row('05001', 1000, '5000000001', 'Alpha town', 600), row('05001', 1000, '5000000002', 'Beta town', 400)],
      entities,
    );
    expect(m.get('05001')).toEqual([
      { geoid: '5000000001', entity: 'town/alpha', name: 'Alpha town', area_inside_m2: 600, share_of_zip_area: 0.6 },
      { geoid: '5000000002', entity: 'town/beta', name: 'Beta town', area_inside_m2: 400, share_of_zip_area: 0.4 },
    ]);
  });
});

describe('assignZipsToTowns (the 80 percent rule, on land area)', () => {
  it('uses the 0.8 threshold the plan names', () => {
    expect(MIN_ZIP_SHARE).toBe(0.8);
  });

  it('excludes a ZIP split 0.6 / 0.4 between two towns and lists it under both', () => {
    const m = zctaToTown(
      [row('05001', 1000, '5000000001', 'Alpha town', 600), row('05001', 1000, '5000000002', 'Beta town', 400)],
      entities,
    );
    const a = assignZipsToTowns(m);
    expect(a.get('5000000001')?.included).toEqual([]);
    expect(a.get('5000000001')?.excluded).toEqual([{ zip: '05001', share_of_zip_area: 0.6 }]);
    expect(a.get('5000000002')?.included).toEqual([]);
    expect(a.get('5000000002')?.excluded).toEqual([{ zip: '05001', share_of_zip_area: 0.4 }]);
  });

  it('uses a ZIP that is 0.95 inside one town, and lists the sliver in the other as excluded', () => {
    const m = zctaToTown(
      [row('05002', 2000, '5000000001', 'Alpha town', 1900), row('05002', 2000, '5000000003', 'Gamma town', 100)],
      entities,
    );
    const a = assignZipsToTowns(m);
    expect(a.get('5000000001')?.included).toEqual([{ zip: '05002', share_of_zip_area: 0.95 }]);
    expect(a.get('5000000001')?.excluded).toEqual([]);
    expect(a.get('5000000003')?.included).toEqual([]);
    expect(a.get('5000000003')?.excluded).toEqual([{ zip: '05002', share_of_zip_area: 0.05 }]);
  });

  it('counts a ZIP exactly at 0.8 as inside', () => {
    const m = zctaToTown(
      [row('05003', 1000, '5000000001', 'Alpha town', 800), row('05003', 1000, '5000000002', 'Beta town', 200)],
      entities,
    );
    expect(assignZipsToTowns(m).get('5000000001')?.included).toEqual([{ zip: '05003', share_of_zip_area: 0.8 }]);
  });

  it('keeps a town with no registry entity, keyed by geoid, so it is reported and not dropped', () => {
    const m = zctaToTown([row('05004', 1000, '5000000004', 'Warner\'s grant', 1000)], entities);
    const a = assignZipsToTowns(m);
    expect(a.get('5000000004')).toMatchObject({ entity: null, name: "Warner's grant" });
    expect(a.get('5000000004')?.included).toHaveLength(1);
  });
});
