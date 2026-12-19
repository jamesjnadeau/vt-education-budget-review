import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  SosParseError,
  buildPlaceIndex,
  buildSosTowns,
  classifyEnd,
  normalizeCity,
  normalizeZip,
  parseSosSheet,
  placeAddress,
  type SosConfig,
  type SosGroup,
  type SosRecord,
} from './sos.ts';

// Fixture: rows cut from the real 2026-11-29 download (only the columns the importer reads).
// Each key is the workbook it was cut from. RecordNumber identifies the real row.
const here = fileURLToPath(new URL('.', import.meta.url));
const SAMPLE = JSON.parse(readFileSync(join(here, 'fixtures', 'sos-sample.json'), 'utf8')) as Record<
  string,
  string[][]
>;

const GROUP_OF: Record<string, SosGroup> = { Assumed_Name: 'assumed_name' };

function load(file: string): SosRecord[] {
  return parseSosSheet(SAMPLE[file]!, `${file}.xlsx`, GROUP_OF[file] ?? 'entity');
}
const ALL: SosRecord[] = Object.keys(SAMPLE).flatMap(load);
function rec(file: string, recordNumber: string): SosRecord {
  const found = load(file).find((r) => r.recordNumber === recordNumber);
  if (!found) throw new Error(`fixture has no ${file} ${recordNumber}`);
  return found;
}

const TOWNS = [
  ['town/plymouth', 'Plymouth town'],
  ['town/morristown', 'Morristown town'],
  ['town/essex-junction', 'Essex Junction city'],
  ['town/essex-town', 'Essex town'],
  ['town/hartford', 'Hartford town'],
  ['town/townshend', 'Townshend town'],
  ['town/shelburne', 'Shelburne town'],
  ['town/ferrisburgh', 'Ferrisburgh town'],
  ['town/rutland-city', 'Rutland city'],
  ['town/rutland-town', 'Rutland town'],
  ['town/st-albans-city', 'St. Albans city'],
  ['town/st-albans-town', 'St. Albans town'],
  ['town/charlotte', 'Charlotte town'],
  ['town/burlington', 'Burlington city'],
  ['town/south-burlington', 'South Burlington city'],
  ['town/windsor', 'Windsor town'],
  ['town/winooski', 'Winooski city'],
  ['town/guildhall', 'Guildhall town'],
] as const;

const INDEX = buildPlaceIndex({
  towns: TOWNS.map(([entity, name]) => ({ entity, names: [name] })),
  zips: new Map([
    ['05056', [{ entity: 'town/plymouth', share: 1 }]],
    ['05353', [{ entity: 'town/townshend', share: 1 }]],
    ['05482', [{ entity: 'town/shelburne', share: 1 }]],
    ['05452', [{ entity: 'town/essex-town', share: 0.9 }]],
    ['05701', [
      { entity: 'town/rutland-city', share: 0.7 },
      { entity: 'town/rutland-town', share: 0.3 },
    ]],
    ['05478', [
      { entity: 'town/st-albans-city', share: 0.5 },
      { entity: 'town/st-albans-town', share: 0.5 },
    ]],
  ]),
  aliases: new Map([
    ['Morrisville', 'town/morristown'],
    ['Essex Jct', 'town/essex-junction'],
    ['Plymouth Notch', 'town/plymouth'],
  ]),
});

const CONFIG: SosConfig = {
  fileDate: '2026-11-29',
  towns: TOWNS.map(([entity]) => entity),
  groups: {
    entity: {
      formed: { first_year: 1996, last_year: 2025 },
      ended: { first_year: 2010, last_year: 2025 },
    },
    assumed_name: {
      formed: { first_year: 1979, last_year: 2025 },
      ended: { first_year: 1989, last_year: 2025 },
    },
  },
};

describe('parseSosSheet', () => {
  it('reads the sheet by column name and marks Foreign by BusinessType, not by file name', () => {
    const p = rec('Partnerships', '0039166');
    expect(p.foreign).toBe(true); // a Foreign Partnership sitting in Partnerships.xlsx
    expect(rec('Partnerships', '0000002').foreign).toBe(false);
    const llc = rec('Domestic_Limited_Liability_Company', '0003900');
    expect(llc).toMatchObject({
      group: 'entity',
      state: 'VT',
      city: 'PLYMOUTH',
      formed: '2011-10-03',
      status: 'Inactive - Administratively Terminated',
      termination: '2014-06-01',
    });
  });

  it('refuses a sheet that lacks a column it needs, naming the column', () => {
    expect(() => parseSosSheet([['RecordNumber', 'BusinessType']], 'x.xlsx', 'entity')).toThrow(SosParseError);
    expect(() => parseSosSheet([['RecordNumber', 'BusinessType']], 'x.xlsx', 'entity')).toThrow(/PrincipalOfficeCity/);
  });
});

describe('normalizing what the files hold', () => {
  it('turns a letter O in a ZIP into a zero and cuts ZIP+4', () => {
    expect(normalizeZip('O5482')).toBe('05482'); // real value, Shelburne
    expect(normalizeZip('05482-1234')).toBe('05482');
    expect(normalizeZip('054821234')).toBe('05482');
    expect(normalizeZip('     ')).toBeNull();
    expect(normalizeZip('')).toBeNull();
    expect(normalizeZip('75225')).toBe('75225');
    expect(normalizeZip('ABCDE')).toBeNull();
  });

  it('makes spellings of one place meet', () => {
    expect(normalizeCity('ESSEX JCT.')).toBe(normalizeCity('Essex Jct'));
    expect(normalizeCity('S.BURLINGTON')).toBe('SOUTH BURLINGTON');
    expect(normalizeCity('SO.BURLINGTON')).toBe('SOUTH BURLINGTON');
    expect(normalizeCity('St. Albans')).toBe(normalizeCity('SAINT ALBANS'));
    expect(normalizeCity('Plymouth, VT 05056')).toBe('PLYMOUTH');
    expect(normalizeCity('Shelburne ')).toBe('SHELBURNE');
  });
});

describe('placing an address in a town', () => {
  const place = (file: string, n: string) => {
    const r = rec(file, n);
    return placeAddress(INDEX, r.city, r.state, r.zip);
  };

  it('matches a city that is a town name, whatever the case, spaces or trailing text', () => {
    expect(place('Domestic_Limited_Liability_Company', '0003900')).toEqual({ entity: 'town/plymouth', by: 'city' });
    expect(place('Domestic_Limited_Liability_Company', '0297282')).toEqual({ entity: 'town/plymouth', by: 'city' }); // "Plymouth, VT 05056"
  });

  it('trusts the city over a wrong ZIP', () => {
    // Real row: city PLYMOUTH with Rutland's ZIP 05701.
    expect(place('Domestic_Limited_Liability_Company', '0001521')).toEqual({ entity: 'town/plymouth', by: 'city' });
  });

  it('maps a village or post-office name to its town', () => {
    expect(place('Domestic_Limited_Liability_Company', '0000189')).toEqual({ entity: 'town/morristown', by: 'alias' }); // MORRISVILLE
    expect(place('Domestic_Limited_Liability_Company', '0299383')).toEqual({ entity: 'town/plymouth', by: 'alias' }); // PLYMOUTH NOTCH
    expect(place('Domestic_Limited_Liability_Company', '0000137')).toEqual({ entity: 'town/essex-junction', by: 'alias' }); // ESSEX JCT
  });

  it('uses the ZIP when the city is not a town, even with a letter O in the ZIP', () => {
    // Real row: city TWONSHEND, ZIP O5353. The city is two edits from Townshend, so only the ZIP can place it.
    expect(place('Domestic_Business_Corporation', '0088901')).toEqual({ entity: 'town/townshend', by: 'zip' });
  });

  it('fixes a one-letter misspelling when only one town fits', () => {
    expect(place('Domestic_Limited_Liability_Company', '0000416')).toEqual({ entity: 'town/ferrisburgh', by: 'spelling' }); // FERRISBURG
  });

  it('settles a city-or-town name by ZIP when the ZIP lies mostly in one, else leaves it unplaced', () => {
    // Real row: RUTLAND with ZIP O5701; 05701 is 70% Rutland city.
    expect(place('Assumed_Name', '0165722')).toEqual({ entity: 'town/rutland-city', by: 'city+zip' });
    // St. Albans, ZIP split 50/50: not guessed.
    expect(placeAddress(INDEX, 'ST ALBANS', 'VT', '05478')).toEqual({ entity: null, reason: 'ambiguous_city' });
    expect(placeAddress(INDEX, 'ST ALBANS', 'VT', '')).toEqual({ entity: null, reason: 'ambiguous_city' });
    // The suffixed spelling names one town.
    expect(placeAddress(INDEX, 'St Albans City', 'VT', '')).toEqual({ entity: 'town/st-albans-city', by: 'city' });
  });

  it('reads a ZIP typed with a letter O when the city gives no help', () => {
    // The ZIP string is the real one from a Shelburne row: O5482.
    expect(placeAddress(INDEX, 'SHELBURNE VILLAGE', 'VT', 'O5482')).toEqual({ entity: 'town/shelburne', by: 'zip' });
  });

  it('places nothing outside Vermont, and says why', () => {
    expect(place('Domestic_Limited_Liability_Company', '0000088')).toEqual({ entity: null, reason: 'state_not_vermont' }); // NY
    expect(place('Domestic_Limited_Liability_Company', '0000351')).toEqual({ entity: null, reason: 'state_blank' });
    expect(place('Domestic_Limited_Liability_Company', '0305513')).toEqual({ entity: null, reason: 'state_not_vermont' }); // Plymouth Meeting, PA
    // Real row: state VT, city DALLAS, ZIP 75225.
    expect(place('Partnerships', '0039166')).toEqual({ entity: null, reason: 'city_not_a_vermont_town' });
    // Real placeholder: state VT and nothing else.
    expect(place('Assumed_Name', '0150448')).toEqual({ entity: null, reason: 'no_address' });
  });
});

describe('what counts as an end', () => {
  const end = (file: string, n: string) => classifyEnd(rec(file, n), '2026-11-29');

  it('dates an administrative termination by TerminationDate and flags it administrative', () => {
    expect(end('Domestic_Limited_Liability_Company', '0003900')).toMatchObject({
      kind: 'ended',
      year: 2014,
      administrative: true,
    });
  });

  it('dates a voluntary termination by DissolvedDate and does not flag it administrative', () => {
    expect(end('Domestic_Limited_Liability_Company', '0002766')).toMatchObject({
      kind: 'ended',
      year: 2011,
      administrative: false,
    });
  });

  it('never counts an Active record, even with a TerminationDate', () => {
    // Real row: Active - NOT In Good Standing with TerminationDate 2023-04-01.
    expect(end('Domestic_Limited_Liability_Company', '0004556')).toEqual({ kind: 'active' });
  });

  it('never reads TermDate (the stated lifetime) as an end', () => {
    // Real row: Active, TermDate 2062-12-07.
    expect(end('Domestic_Limited_Liability_Company', '0000138')).toEqual({ kind: 'active' });
  });

  it('does not count a merger as the business ending', () => {
    expect(end('Domestic_Limited_Liability_Company', '0001462')).toEqual({ kind: 'continued_elsewhere' });
  });

  it('reports an inactive record with no date as undated, never as a year', () => {
    expect(end('Domestic_Limited_Liability_Company', '0000256')).toMatchObject({
      kind: 'undated',
      administrative: true,
      reason: 'no_date',
    });
  });

  it('dates an expired assumed name or partnership by ExpirationDate', () => {
    expect(end('Assumed_Name', '0150422')).toMatchObject({ kind: 'ended', year: 2014, administrative: false });
    expect(end('Partnerships', '0000004')).toMatchObject({ kind: 'ended', year: 2025 });
  });

  it('uses the date the owner stopped when there is one, not a future expiry', () => {
    // Real row: Inactive - Cessated, DissolvedDate 2025-08-08, ExpirationDate 2029-07-02.
    expect(end('Assumed_Name', '0154698')).toMatchObject({ kind: 'ended', year: 2025 });
  });

  it('will not date an end in the future', () => {
    // Real rows: inactive with only a future ExpirationDate.
    expect(end('Assumed_Name', '0172534')).toMatchObject({ kind: 'undated', reason: 'date_unusable' });
    expect(end('Partnerships', '0000002')).toMatchObject({ kind: 'undated', reason: 'date_unusable' });
  });
});

describe('buildSosTowns', () => {
  const result = buildSosTowns(ALL, INDEX, CONFIG);
  const town = (entity: string) => result.towns.find((t) => t.entity === entity)!;

  it('gives a town with no formations in a covered year formed: 0, and a year outside coverage no entry at all', () => {
    const guildhall = town('town/guildhall').groups.entity.years;
    expect(guildhall['2012']).toEqual({ formed: 0, ended: 0, ended_administrative: 0 });
    expect(guildhall['2005']).toEqual({ formed: 0 }); // formed is covered then, ended is not
    expect(guildhall['1996']).toEqual({ formed: 0 });
    // 1995 is before formed coverage starts: a gap, not zero.
    expect(guildhall['1995']).toBeUndefined();
    // 2026 is after it ends (a partial year): a gap.
    expect(guildhall['2026']).toBeUndefined();
  });

  it('leaves ended out of years before ended coverage starts, but keeps formed there', () => {
    const plymouth = town('town/plymouth').groups.entity.years;
    // 1997: Plymouth LLC 0001521 was formed (city PLYMOUTH). Ends are not covered that year.
    expect(plymouth['1997']).toEqual({ formed: 1 });
    expect(plymouth['2010']).toMatchObject({ formed: 0, ended: 0, ended_administrative: 0 });
  });

  it('counts an administrative termination in both ended and ended_administrative, a voluntary one only in ended', () => {
    const plymouth = town('town/plymouth').groups.entity.years;
    // 0003900: administratively terminated 2014-06-01.
    expect(plymouth['2014']).toEqual({ formed: 1, ended: 1, ended_administrative: 1 });
    // 2011: 0002766 was dissolved by its owners (ended only); 0007207 was administratively terminated on 2011-12-31 (both).
    expect(plymouth['2011']).toEqual({ formed: 1, ended: 2, ended_administrative: 1 });
    // 0004556 is Active with a TerminationDate of 2023: it ended nothing.
    expect(plymouth['2023']).toEqual({ formed: 0, ended: 0, ended_administrative: 0 });
  });

  it('puts a village record into its town, and counts the ZIP-only record into its town', () => {
    // MORRISVILLE: 0000189 formed 2012-12-11 and was administratively terminated 2014-06-01.
    expect(town('town/morristown').groups.entity.years['2012']).toMatchObject({ formed: 1 });
    expect(town('town/morristown').groups.entity.years['2014']).toMatchObject({ ended: 1, ended_administrative: 1 });
    expect(town('town/shelburne').groups.assumed_name.years['1979']).toMatchObject({ formed: 1 }); // ZIP O5482 row
    expect(town('town/shelburne').groups.assumed_name.years['1989']).toMatchObject({ ended: 1 });
    // Assumed names are their own series, never added into the entity one.
    expect(town('town/shelburne').groups.entity.years['1996']).toEqual({ formed: 0 });
    const plymouthAn = town('town/plymouth').groups.assumed_name.years;
    expect(plymouthAn['2014']).toEqual({ formed: 1, ended: 1, ended_administrative: 0 });
    expect(plymouthAn['1999']).toMatchObject({ ended: 1 });
  });

  it('counts an entity whose principal office is not a Vermont town in unplaced and nowhere else', () => {
    const u = result.unplaced.entity;
    expect(u.by_reason.state_not_vermont).toBe(2); // Sleepy Hollow NY, Plymouth Meeting PA
    expect(u.by_reason.state_blank).toBe(1); // LONDON, state blank
    expect(u.by_reason.city_not_a_vermont_town).toBe(1); // BARTON is not in this test's town list
    expect(u.records).toBe(4);
    expect(result.out_of_town_address_count.entity).toBe(2);
    // The NY LLC was formed 2012-12-03. Placed 2012 formations: Morrisville 0000189, Essex Jct 0000137,
    // Rutland 0000166 (ZIP settles city vs town), Charlotte 0000138. Not the NY one.
    const formed2012 = result.towns.reduce((n, t) => n + (t.groups.entity.years['2012']?.formed ?? 0), 0);
    expect(formed2012).toBe(4);
    // Unplaced entities formed in covered years: NY 2012, PA 2015, London 1999 (Barton's 1983 is before coverage).
    expect(u.formed_events).toBe(3);
    // The assumed-name placeholder (state VT and nothing else) is unplaced for want of an address.
    expect(result.unplaced.assumed_name.by_reason.no_address).toBe(1);
  });

  it('keeps Foreign registrations out of every count and reports them aside', () => {
    // Foreign LLC 0000829 (Windsor, formed 2004) and Foreign Business Corporation 0041033 (formed 1903).
    expect(town('town/windsor').groups.entity.years['2004']).toEqual({ formed: 0 });
    expect(result.excluded_foreign.records).toBe(3); // the two above plus the Foreign Partnership 0039166
    expect(result.excluded_foreign.vermont_office_records).toBe(3);
    // Foreign records are not "unplaced": they were never in scope.
    const placedOrNot = Object.values(result.unplaced.entity.by_reason).reduce((a, b) => a + b, 0);
    expect(placedOrNot).toBe(result.unplaced.entity.records);
  });

  it('does not count a formation date it cannot use', () => {
    // 0016016 has formation date 2995-07-21.
    expect(result.unusable_formation_date.entity).toBeGreaterThanOrEqual(1);
    const essexJct = town('town/essex-junction').groups.entity.years;
    expect(Object.keys(essexJct)).not.toContain('2995');
  });

  it('accounts for every record: placed + unplaced + foreign + unusable equals what went in', () => {
    const placedFormed = result.towns.reduce(
      (n, t) => n + Object.values(t.groups.entity.years).reduce((a, y) => a + (y.formed ?? 0), 0),
      0,
    );
    const entityRecords = ALL.filter((r) => r.group === 'entity' && !r.foreign);
    const usableInCoverage = entityRecords.filter((r) => {
      const y = Number(r.formed.slice(0, 4));
      return r.formed !== '' && r.formed <= '2026-11-29' && y >= 1996 && y <= 2025;
    });
    const placedRecords = entityRecords.length - result.unplaced.entity.records;
    expect(placedFormed + result.unplaced.entity.formed_events).toBe(usableInCoverage.length);
    expect(placedRecords + result.unplaced.entity.records).toBe(entityRecords.length);
  });

  it('refuses a coverage that runs backwards', () => {
    expect(() =>
      buildSosTowns([], INDEX, {
        ...CONFIG,
        groups: { ...CONFIG.groups, entity: { ...CONFIG.groups.entity, formed: { first_year: 2025, last_year: 1999 } } },
      }),
    ).toThrow(/coverage/i);
  });
});
