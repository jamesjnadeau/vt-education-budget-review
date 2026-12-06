import { describe, expect, it } from 'vitest';

import type { RegistryEntity } from '../registry/types.ts';
import { assemblePepHistory, parsePepFile, splitCsvLine, type PepFileInput } from './pep-history.ts';

const town = (slug: string): RegistryEntity =>
  ({
    slug,
    name: slug,
    type: 'town',
    aoe_server_id: null,
    edfi_id: null,
    effective_from: null,
    effective_from_basis: 'unknown',
    effective_to: null,
    effective_to_basis: 'unknown',
    successor: null,
    successor_basis: null,
    supervisory_union: null,
    operated_by: null,
    reporting_only: false,
    member_towns: [],
    grades: [],
    website: null,
    latitude: null,
    longitude: null,
    manual_overrides: [],
    notes: null,
  }) as RegistryEntity;

const registry = new Map(
  ['town/plymouth', 'town/andover', 'town/enosburgh', 'town/essex-junction'].map((s) => [s, town(s)]),
);

/** sub-est00int.csv shape: 2000-2010 intercensal, national, CRLF line ends. */
const F00 = 'sub-est00int.csv';
const HEAD_00 =
  'SUMLEV,STATE,COUNTY,PLACE,COUSUB,NAME,STNAME,ESTIMATESBASE2000,' +
  'POPESTIMATE2000,POPESTIMATE2001,POPESTIMATE2002,POPESTIMATE2003,POPESTIMATE2004,' +
  'POPESTIMATE2005,POPESTIMATE2006,POPESTIMATE2007,POPESTIMATE2008,POPESTIMATE2009,' +
  'CENSUS2010POP,POPESTIMATE2010';
const CSV_00 = [
  HEAD_00,
  // Plymouth, from the live file: 2000 560 ... 2009 614, census 619, 2010 619.
  '061,50,027,99999,56050,Plymouth town,Vermont,558,560,568,576,583,590,594,599,604,609,614,619,619',
  '061,50,001,99999,01850,Andover town,Vermont,1,100,101,102,103,104,105,106,107,108,109,110,111',
  // Respelled in 2020: Enosburg, old GEOID.
  '061,50,011,99999,23875,Enosburg town,Vermont,1,200,201,202,203,204,205,206,207,208,209,210,211',
  // A place (SUMLEV 162), a county (050) and a town in another state must all be ignored.
  '162,50,000,12100,00000,Essex Junction village,Vermont,1,9,9,9,9,9,9,9,9,9,9,9,9',
  '050,50,027,00000,00000,Windsor County,Vermont,1,9,9,9,9,9,9,9,9,9,9,9,9',
  '061,36,001,99999,56050,Plymouth town,New York,1,7,7,7,7,7,7,7,7,7,7,7,7',
].join('\r\n') + '\r\n';

/** sub-est2020int.csv shape: no POPESTIMATE2020, CENSUS2020POP instead. */
const F20 = 'sub-est2020int.csv';
const HEAD_20 =
  'SUMLEV,STATE,COUNTY,PLACE,COUSUB,CONCIT,PRIMGEO_FLAG,FUNCSTAT,NAME,STNAME,ESTIMATESBASE2010,' +
  'POPESTIMATE2010,POPESTIMATE2011,POPESTIMATE2012,POPESTIMATE2013,POPESTIMATE2014,' +
  'POPESTIMATE2015,POPESTIMATE2016,POPESTIMATE2017,POPESTIMATE2018,POPESTIMATE2019,CENSUS2020POP';
const CSV_20 = [
  HEAD_20,
  '061,50,027,99999,56050,99999,1,A,Plymouth town,Vermont,619,620,624,622,626,627,630,632,635,639,638,640',
  '061,50,001,99999,01850,99999,1,A,Andover town,Vermont,1,112,113,114,115,116,117,118,119,120,121,122',
  '061,50,011,99999,24050,99999,1,A,Enosburgh town,Vermont,1,212,213,214,215,216,217,218,219,220,221,222',
].join('\n') + '\n';

/** sub-est2025_50.csv shape: 2020-2025, Vermont only. Essex Junction city is new. */
const F25 = 'sub-est2025_50.csv';
const HEAD_25 =
  'SUMLEV,STATE,COUNTY,PLACE,COUSUB,CONCIT,PRIMGEO_FLAG,FUNCSTAT,NAME,STNAME,ESTIMATESBASE2020,' +
  'POPESTIMATE2020,POPESTIMATE2021,POPESTIMATE2022,POPESTIMATE2023,POPESTIMATE2024,POPESTIMATE2025';
const CSV_25 = [
  HEAD_25,
  '061,50,027,99999,56050,99999,1,A,Plymouth town,Vermont,637,637,643,638,644,646,649',
  '061,50,001,99999,01850,99999,1,A,Andover town,Vermont,1,123,124,125,126,127,128',
  '061,50,011,99999,24050,99999,1,A,Enosburgh town,Vermont,1,223,224,225,226,227,228',
  '061,50,007,99999,24175,99999,1,A,Essex Junction city,Vermont,1,10000,10001,10002,10003,10004,10005',
  "061,50,009,99999,82750,99999,1,A,Warren's gore,Vermont,0,0,0,0,0,0,0",
].join('\n') + '\n';

const input = (file: string, text: string): PepFileInput => ({ file, text });

describe('splitCsvLine', () => {
  it('splits plain fields and respects quoted commas', () => {
    expect(splitCsvLine('a,b,c')).toEqual(['a', 'b', 'c']);
    expect(splitCsvLine('061,11,"Washington, District of Columbia",1')).toEqual([
      '061', '11', 'Washington, District of Columbia', '1',
    ]);
  });
});

describe('parsePepFile', () => {
  it('reads SUMLEV 061 Vermont rows only, from a national file with CRLF line ends', () => {
    const parsed = parsePepFile(CSV_00, F00);
    expect([...parsed.keys()].sort()).toEqual(['5000101850', '5001123875', '5002756050']);
  });

  it('reads POPESTIMATE2000..2010 and leaves out the census count and base columns', () => {
    const plymouth = parsePepFile(CSV_00, F00).get('5002756050');
    expect(plymouth?.name).toBe('Plymouth town');
    expect(plymouth?.years).toEqual({
      2000: 560, 2001: 568, 2002: 576, 2003: 583, 2004: 590, 2005: 594,
      2006: 599, 2007: 604, 2008: 609, 2009: 614, 2010: 619,
    });
  });

  it('has no 2020 estimate in the 2010-2020 intercensal file (CENSUS2020POP is a count, not an estimate)', () => {
    const plymouth = parsePepFile(CSV_20, F20).get('5002756050');
    expect(plymouth?.years[2010]).toBe(620);
    expect(plymouth?.years[2019]).toBe(638);
    expect(plymouth?.years[2020]).toBeUndefined();
  });

  it('refuses a file with no SUMLEV column rather than guessing', () => {
    expect(() => parsePepFile('STATE,NAME\n50,x\n', 'bad.csv')).toThrow(/SUMLEV/);
  });
});

describe('assemblePepHistory', () => {
  const files = [input(F00, CSV_00), input(F20, CSV_20), input(F25, CSV_25)];

  it('gives Plymouth every year 2000-2025 with no gap', () => {
    const out = assemblePepHistory(files, registry);
    const p = out.towns.find((t) => t.entity === 'town/plymouth');
    expect(Object.keys(p?.years ?? {}).map(Number)).toEqual(
      Array.from({ length: 26 }, (_, i) => 2000 + i),
    );
  });

  it('keeps the later file where years overlap, and records which file each year came from', () => {
    const out = assemblePepHistory(files, registry);
    const p = out.towns.find((t) => t.entity === 'town/plymouth');
    // 2010 is in both intercensal files (619 and 620): the 2010-2020 file wins.
    expect(p?.years['2010']).toBe(620);
    // 2020 is only an estimate in the vintage-2025 file.
    expect(p?.years['2020']).toBe(637);
    expect(out.year_sources['2009']).toBe(F00);
    expect(out.year_sources['2010']).toBe(F20);
    expect(out.year_sources['2019']).toBe(F20);
    expect(out.year_sources['2020']).toBe(F25);
    expect(out.year_sources['2025']).toBe(F25);
    expect(out.source_exceptions).toEqual([]);
  });

  it('does not depend on the order files are given in: oldest file first is the contract, but a later year range wins', () => {
    const out = assemblePepHistory([input(F25, CSV_25), input(F20, CSV_20), input(F00, CSV_00)], registry);
    // Callers pass oldest -> newest; the assembler sorts by the earliest year in each file.
    expect(out.towns.find((t) => t.entity === 'town/plymouth')?.years['2010']).toBe(620);
  });

  it('follows Enosburg (2000-2010 file) into Enosburgh (later files) as one town', () => {
    const out = assemblePepHistory(files, registry);
    const e = out.towns.filter((t) => t.entity === 'town/enosburgh');
    expect(e).toHaveLength(1);
    expect(e[0]?.years['2000']).toBe(200);
    expect(e[0]?.years['2025']).toBe(228);
    expect(e[0]?.geoid).toBe('5001124050');
    expect(e[0]?.other_geoids).toEqual({ [F00]: '5001123875' });
  });

  it('gives Essex Junction city only the years the 2025 file publishes it', () => {
    const out = assemblePepHistory(files, registry);
    const ej = out.towns.find((t) => t.entity === 'town/essex-junction');
    expect(Object.keys(ej?.years ?? {})).toEqual(['2020', '2021', '2022', '2023', '2024', '2025']);
  });

  it('lists a subdivision with no registry town by name and file instead of dropping it', () => {
    const out = assemblePepHistory(files, registry);
    expect(out.unjoined).toEqual([
      { geoid: '5000982750', name: "Warren's gore", file: F25 },
    ]);
  });

  it('says in series_notes that every figure is a modelled estimate and which years differ from a census', () => {
    const notes = assemblePepHistory(files, registry).series_notes.join(' ');
    expect(notes).toMatch(/estimate/i);
    expect(notes).toMatch(/2010/);
    expect(notes).toMatch(/2020/);
  });
});
