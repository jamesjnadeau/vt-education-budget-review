/**
 * Secretary of State business registry: formations and terminations by town and year.
 *
 * Input is the "Business Details" sheet of each Weekly Full Data Download workbook
 * (see docs/economics/sos-profile.md for what the files hold and why the rules below
 * are what they are). Output is counts only; no business name, address or person is
 * kept.
 *
 * WHAT IS A GAP AND WHAT IS ZERO
 *
 *  - Each file group has a covered range of years for formations and another for
 *    endings. Inside the range a town with nothing in a year has 0. Outside the range
 *    the year has no entry at all. A year can be covered for formations and not for
 *    endings (the registry only began dating administrative terminations around
 *    2008-2010); then the entry has `formed` and no `ended`.
 *
 *  - Foreign registrations are left out of every count. DateOfIncorporation on those
 *    is the home-state date, and about half of the ended ones have no end date.
 *
 *  - A record is placed in a town only if PrincipalOfficeState is VT and the city or ZIP
 *    names one town. Anything else increments nothing and is counted in `unplaced`
 *    with a reason, so every record is somewhere.
 *
 *  - A record that ended but has no usable end date is counted in `undated_end`, never
 *    guessed into a year.
 */

import { MIN_ZIP_SHARE } from '../census/zcta.ts';

export type SosGroup = 'entity' | 'assumed_name';
export const SOS_GROUPS: readonly SosGroup[] = ['entity', 'assumed_name'];

export class SosParseError extends Error {}

export interface SosRecord {
  readonly file: string;
  readonly recordNumber: string;
  readonly group: SosGroup;
  /** BusinessType starts with "Foreign". The file name does not say (Partnerships.xlsx holds both). */
  readonly foreign: boolean;
  readonly state: string;
  readonly city: string;
  readonly zip: string;
  readonly formed: string;
  readonly status: string;
  readonly termination: string;
  readonly dissolved: string;
  readonly expiration: string;
}

const REQUIRED = [
  'BusinessType',
  'PrincipalOfficeCity',
  'PrincipalOfficeState',
  'PrincipalOfficeZipCode',
  'DateOfIncorporation',
  'BusinessStatus',
  'TerminationDate',
  'DissolvedDate',
] as const;

type Cell = string | number | boolean | null | undefined;

const text = (c: Cell): string => (c === null || c === undefined ? '' : String(c).trim());

/** Rows of one "Business Details" sheet (row 0 is the header). Columns are found by name. */
export function parseSosSheet(
  rows: readonly (readonly Cell[])[],
  file: string,
  group: SosGroup,
): SosRecord[] {
  const header = (rows[0] ?? []).map((h) => text(h));
  const at = (name: string): number => header.indexOf(name);
  for (const name of REQUIRED) {
    if (at(name) < 0) {
      throw new SosParseError(`${file}: the sheet has no ${name} column. Columns present: ${header.join(', ')}.`);
    }
  }
  const col = {
    number: at('RecordNumber'),
    type: at('BusinessType'),
    city: at('PrincipalOfficeCity'),
    state: at('PrincipalOfficeState'),
    zip: at('PrincipalOfficeZipCode'),
    formed: at('DateOfIncorporation'),
    status: at('BusinessStatus'),
    term: at('TerminationDate'),
    dissolved: at('DissolvedDate'),
    expiration: at('ExpirationDate'),
  };
  const out: SosRecord[] = [];
  for (const r of rows.slice(1)) {
    out.push({
      file,
      recordNumber: col.number >= 0 ? text(r[col.number]) : '',
      group,
      foreign: text(r[col.type]).toUpperCase().startsWith('FOREIGN'),
      state: text(r[col.state]).toUpperCase(),
      city: text(r[col.city]),
      zip: text(r[col.zip]),
      formed: text(r[col.formed]),
      status: text(r[col.status]),
      termination: text(r[col.term]),
      dissolved: text(r[col.dissolved]),
      expiration: col.expiration >= 0 ? text(r[col.expiration]) : '',
    });
  }
  return out;
}

// --- normalizing -------------------------------------------------------------

/** "O5482" -> "05482" (a letter O for a zero is the commonest typo); ZIP+4 is cut to five. */
export function normalizeZip(raw: string): string | null {
  const s = raw.trim().toUpperCase().replace(/O/g, '0').replace(/[\s-]/g, '');
  const m = /^(\d{5})(\d{4})?$/.exec(s);
  return m ? (m[1] as string) : null;
}

const FIRST_WORD: Readonly<Record<string, string>> = {
  ST: 'SAINT',
  MT: 'MOUNT',
  N: 'NORTH',
  S: 'SOUTH',
  E: 'EAST',
  W: 'WEST',
  NO: 'NORTH',
  SO: 'SOUTH',
};

/**
 * One spelling for a place name: upper case, no punctuation, "St." and "Mt." spelled out,
 * "S." and "No." as South and North at the start, and text after a comma ("Plymouth, VT 05056")
 * dropped.
 */
export function normalizeCity(raw: string): string {
  let s = (raw.split(',')[0] ?? '').toUpperCase();
  s = s.replace(/&/g, ' AND ').replace(/['\u2019]/g, '').replace(/[^A-Z0-9 ]/g, ' ');
  const tokens = s.split(/\s+/).filter(Boolean);
  while (tokens.length > 1 && (tokens[tokens.length - 1] === 'VT' || tokens[tokens.length - 1] === 'VERMONT')) {
    tokens.pop();
  }
  while (tokens.length > 1 && /^\d{5}$/.test(tokens[tokens.length - 1] as string)) tokens.pop();
  if (tokens.length > 1 && FIRST_WORD[tokens[0] as string]) tokens[0] = FIRST_WORD[tokens[0] as string] as string;
  return tokens.join(' ');
}

const SUFFIXES = new Set(['TOWN', 'CITY', 'VILLAGE', 'CDP']);

function withoutSuffix(key: string): string {
  const t = key.split(' ');
  return t.length > 1 && SUFFIXES.has(t[t.length - 1] as string) ? t.slice(0, -1).join(' ') : key;
}

/** True when the two strings differ by exactly one inserted, deleted or changed letter. */
function oneEdit(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    let diff = 0;
    for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i] && (diff += 1) > 1) return false;
    return diff === 1;
  }
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  for (let i = 0; i < l.length; i += 1) if (l.slice(0, i) + l.slice(i + 1) === s) return true;
  return false;
}

// --- placing -----------------------------------------------------------------

export interface PlaceIndexInput {
  /** Every Vermont town, each with the names it goes by ("Plymouth town", "St. Albans city"). */
  readonly towns: readonly { readonly entity: string; readonly names: readonly string[] }[];
  /** ZIP -> the towns it lies in, with each town's share of the ZIP's area. */
  readonly zips: ReadonlyMap<string, readonly { readonly entity: string; readonly share: number }[]>;
  /** Village or post-office name -> town entity. */
  readonly aliases: ReadonlyMap<string, string>;
}

export interface PlaceIndex {
  readonly towns: ReadonlySet<string>;
  readonly byKey: ReadonlyMap<string, ReadonlySet<string>>;
  readonly aliases: ReadonlyMap<string, string>;
  readonly zips: ReadonlyMap<string, readonly { readonly entity: string; readonly share: number }[]>;
  readonly zipTown: ReadonlyMap<string, string>;
}

export function buildPlaceIndex(input: PlaceIndexInput): PlaceIndex {
  const towns = new Set(input.towns.map((t) => t.entity));
  const byKey = new Map<string, Set<string>>();
  const add = (key: string, entity: string) => {
    if (!key) return;
    const set = byKey.get(key) ?? new Set<string>();
    set.add(entity);
    byKey.set(key, set);
  };
  for (const t of input.towns) {
    for (const name of t.names) {
      const full = normalizeCity(name);
      add(full, t.entity);
      add(withoutSuffix(full), t.entity);
    }
  }
  const aliases = new Map<string, string>();
  for (const [name, entity] of input.aliases) {
    if (!towns.has(entity)) {
      throw new Error(`Village list maps "${name}" to ${entity}, which is not a town in the list.`);
    }
    aliases.set(normalizeCity(name), entity);
  }
  const zipTown = new Map<string, string>();
  for (const [zip, shares] of input.zips) {
    const best = [...shares].sort((a, b) => b.share - a.share || a.entity.localeCompare(b.entity))[0];
    if (best && best.share >= MIN_ZIP_SHARE && towns.has(best.entity)) zipTown.set(zip, best.entity);
  }
  return { towns, byKey, aliases, zips: input.zips, zipTown };
}

export type UnplacedReason =
  | 'state_blank'
  | 'state_not_vermont'
  | 'no_address'
  | 'ambiguous_city'
  | 'city_not_a_vermont_town'
  | 'zip_not_in_one_town';

export const UNPLACED_REASONS: readonly UnplacedReason[] = [
  'state_blank',
  'state_not_vermont',
  'no_address',
  'ambiguous_city',
  'city_not_a_vermont_town',
  'zip_not_in_one_town',
];

export type PlacedBy = 'city' | 'city+zip' | 'alias' | 'zip' | 'spelling';
export const PLACED_BY: readonly PlacedBy[] = ['city', 'city+zip', 'alias', 'zip', 'spelling'];

export type Placement =
  | { readonly entity: string; readonly by: PlacedBy }
  | { readonly entity: null; readonly reason: UnplacedReason };

/** Share a candidate must hold, of the candidates' combined share of a ZIP, to settle a city-or-town name. */
const TIE_BREAK_SHARE = 0.6;

/**
 * Order: the city names a town; else a village list names it; else the ZIP lies (nearly)
 * wholly in one town; else the city is one letter off exactly one town. A city that is
 * also a town name wins over a ZIP that points elsewhere (typed ZIPs are wrong too).
 */
export function placeAddress(index: PlaceIndex, city: string, state: string, zip: string): Placement {
  const st = state.trim().toUpperCase();
  if (st === '') return { entity: null, reason: 'state_blank' };
  if (st !== 'VT') return { entity: null, reason: 'state_not_vermont' };

  const key = normalizeCity(city);
  const z = normalizeZip(zip);
  if (key === '' && z === null) return { entity: null, reason: 'no_address' };

  if (key !== '') {
    const hits = index.byKey.get(key);
    if (hits && hits.size === 1) return { entity: [...hits][0] as string, by: 'city' };
    if (hits && hits.size > 1) {
      const shares = z ? (index.zips.get(z) ?? []).filter((s) => hits.has(s.entity)) : [];
      const total = shares.reduce((n, s) => n + s.share, 0);
      const best = [...shares].sort((a, b) => b.share - a.share || a.entity.localeCompare(b.entity))[0];
      if (best && total > 0 && best.share / total >= TIE_BREAK_SHARE) return { entity: best.entity, by: 'city+zip' };
      return { entity: null, reason: 'ambiguous_city' };
    }
    const alias = index.aliases.get(key);
    if (alias) return { entity: alias, by: 'alias' };
  }

  const byZip = z ? index.zipTown.get(z) : undefined;
  if (byZip) return { entity: byZip, by: 'zip' };

  if (key.length >= 6) {
    const near = new Set<string>();
    for (const [k, entities] of index.byKey) {
      if (oneEdit(key, k)) for (const e of entities) near.add(e);
    }
    for (const [k, entity] of index.aliases) if (oneEdit(key, k)) near.add(entity);
    if (near.size === 1) return { entity: [...near][0] as string, by: 'spelling' };
  }

  return { entity: null, reason: key === '' ? 'zip_not_in_one_town' : 'city_not_a_vermont_town' };
}

// --- ends --------------------------------------------------------------------

export type EndOutcome =
  | { readonly kind: 'active' }
  | { readonly kind: 'continued_elsewhere' }
  | { readonly kind: 'unrecognized' }
  | { readonly kind: 'ended'; readonly year: number; readonly administrative: boolean }
  | {
      readonly kind: 'undated';
      readonly administrative: boolean;
      readonly reason: 'no_date' | 'date_unusable';
    };

const BARE_ENDED = new Set(['Dissolved', 'Terminated', 'Cancelled', 'Revoked', 'Withdrawn', 'Cessated']);
const CONTINUED = new Set([
  'Inactive - Merged',
  'Inactive - Converted',
  'Inactive - Domesticated',
  'Inactive - Redomisticated', // sic, as the registry spells it
]);

/** A date the registry could have written: ISO, 1900 or later, not after the day the file was made. */
export function usableDate(value: string, fileDate: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}`;
  if (Number(m[1]) < 1900 || iso > fileDate) return null;
  return iso;
}

/**
 * Whether a record is an ended business, and in which year.
 *
 * Only a status that says inactive counts; a TerminationDate on an Active record is the
 * date a late annual report started the clock, not an end. TermDate is the entity's stated
 * lifetime and is never read. Merged, converted and domesticated records carried on under
 * another registration.
 *
 * Which date: administrative terminations are dated by TerminationDate; every other ending
 * by DissolvedDate, then TerminationDate; and, for registrations that run for a term
 * (partnerships, assumed names), ExpirationDate when nothing earlier is given.
 */
export function classifyEnd(r: SosRecord, fileDate: string): EndOutcome {
  const s = r.status;
  if (s.startsWith('Active') || s.startsWith('Pending')) return { kind: 'active' };
  if (CONTINUED.has(s)) return { kind: 'continued_elsewhere' };
  if (!s.startsWith('Inactive') && !BARE_ENDED.has(s)) return { kind: 'unrecognized' };

  const administrative = s.startsWith('Inactive - Administratively');
  const candidates = administrative
    ? [r.termination, r.dissolved, r.expiration]
    : [r.dissolved, r.termination, r.expiration];
  const present = candidates.filter((c) => c !== '');
  for (const c of present) {
    const iso = usableDate(c, fileDate);
    if (iso) return { kind: 'ended', year: Number(iso.slice(0, 4)), administrative };
  }
  return { kind: 'undated', administrative, reason: present.length === 0 ? 'no_date' : 'date_unusable' };
}

// --- counting ----------------------------------------------------------------

export interface Coverage {
  readonly first_year: number;
  readonly last_year: number;
}

export interface GroupConfig {
  readonly formed: Coverage;
  readonly ended: Coverage;
}

export interface SosConfig {
  /** The day the registry made the files (2026-11-29). Dates after it are not real. */
  readonly fileDate: string;
  readonly towns: readonly string[];
  readonly groups: Readonly<Record<SosGroup, GroupConfig>>;
}

export interface YearCounts {
  formed?: number;
  ended?: number;
  ended_administrative?: number;
}

export interface TownSeries {
  readonly entity: string;
  readonly groups: Record<SosGroup, { years: Record<string, YearCounts> }>;
}

export interface UnplacedTotals {
  records: number;
  by_reason: Record<UnplacedReason, number>;
  /** Formations in covered years belonging to records that could not be placed. */
  formed_events: number;
  ended_events: number;
  ended_administrative_events: number;
}

export interface SosResult {
  readonly towns: TownSeries[];
  readonly placed: Record<SosGroup, { records: number; by: Record<PlacedBy, number> }>;
  readonly unplaced: Record<SosGroup, UnplacedTotals>;
  /** Records whose principal office is outside Vermont (a subset of unplaced). */
  readonly out_of_town_address_count: Record<SosGroup, number>;
  readonly excluded_foreign: {
    records: number;
    vermont_office_records: number;
    by_file: Record<string, { records: number; vermont_office_records: number }>;
  };
  readonly unusable_formation_date: Record<SosGroup, number>;
  readonly undated_end: Record<SosGroup, { records: number; administrative: number }>;
  readonly continued_elsewhere: Record<SosGroup, number>;
  /** Placed or unplaced events whose year falls outside the covered range (for example 2026, a partial year). */
  readonly events_outside_coverage: Record<SosGroup, { formed: number; ended: number }>;
  readonly unrecognized_status: Record<string, number>;
  /** Vermont-state records whose city matched nothing, most common first. */
  readonly unmatched_cities: { city: string; records: number }[];
}

function checkCoverage(name: string, c: Coverage): void {
  if (!Number.isInteger(c.first_year) || !Number.isInteger(c.last_year) || c.first_year > c.last_year) {
    throw new Error(`Bad coverage for ${name}: ${c.first_year} to ${c.last_year}.`);
  }
}

const within = (year: number, c: Coverage) => year >= c.first_year && year <= c.last_year;

function byGroup<T>(make: () => T): Record<SosGroup, T> {
  return { entity: make(), assumed_name: make() };
}

const reasonTable = (): Record<UnplacedReason, number> =>
  Object.fromEntries(UNPLACED_REASONS.map((r) => [r, 0])) as Record<UnplacedReason, number>;

export function buildSosTowns(
  records: readonly SosRecord[],
  index: PlaceIndex,
  config: SosConfig,
): SosResult {
  for (const g of SOS_GROUPS) {
    checkCoverage(`${g} formed`, config.groups[g].formed);
    checkCoverage(`${g} ended`, config.groups[g].ended);
  }

  const series = new Map<string, TownSeries>();
  for (const entity of [...config.towns].sort()) {
    const groups = byGroup(() => ({ years: {} as Record<string, YearCounts> }));
    for (const g of SOS_GROUPS) {
      const { formed, ended } = config.groups[g];
      const first = Math.min(formed.first_year, ended.first_year);
      const last = Math.max(formed.last_year, ended.last_year);
      for (let y = first; y <= last; y += 1) {
        const entry: YearCounts = {};
        if (within(y, formed)) entry.formed = 0;
        if (within(y, ended)) {
          entry.ended = 0;
          entry.ended_administrative = 0;
        }
        if (Object.keys(entry).length > 0) groups[g].years[String(y)] = entry;
      }
    }
    series.set(entity, { entity, groups });
  }

  const placed = byGroup(() => ({
    records: 0,
    by: Object.fromEntries(PLACED_BY.map((b) => [b, 0])) as Record<PlacedBy, number>,
  }));
  const unplaced = byGroup<UnplacedTotals>(() => ({
    records: 0,
    by_reason: reasonTable(),
    formed_events: 0,
    ended_events: 0,
    ended_administrative_events: 0,
  }));
  const outOfTown = byGroup(() => 0);
  const unusable = byGroup(() => 0);
  const undated = byGroup(() => ({ records: 0, administrative: 0 }));
  const continued = byGroup(() => 0);
  const outside = byGroup(() => ({ formed: 0, ended: 0 }));
  const unrecognized: Record<string, number> = {};
  const unmatched = new Map<string, number>();
  const foreign = {
    records: 0,
    vermont_office_records: 0,
    by_file: {} as Record<string, { records: number; vermont_office_records: number }>,
  };

  for (const r of records) {
    if (r.foreign) {
      const f = (foreign.by_file[r.file] ??= { records: 0, vermont_office_records: 0 });
      foreign.records += 1;
      f.records += 1;
      if (r.state === 'VT') {
        foreign.vermont_office_records += 1;
        f.vermont_office_records += 1;
      }
      continue;
    }

    const g = r.group;
    const cfg = config.groups[g];
    const place = placeAddress(index, r.city, r.state, r.zip);

    // What this record contributes, before knowing where it goes.
    let formedYear: number | null = null;
    const formedIso = usableDate(r.formed, config.fileDate);
    if (!formedIso) unusable[g] += 1;
    else {
      const y = Number(formedIso.slice(0, 4));
      if (within(y, cfg.formed)) formedYear = y;
      else outside[g].formed += 1;
    }

    const end = classifyEnd(r, config.fileDate);
    let endedYear: number | null = null;
    let endedAdmin = false;
    if (end.kind === 'ended') {
      if (within(end.year, cfg.ended)) {
        endedYear = end.year;
        endedAdmin = end.administrative;
      } else outside[g].ended += 1;
    } else if (end.kind === 'undated') {
      undated[g].records += 1;
      if (end.administrative) undated[g].administrative += 1;
    } else if (end.kind === 'continued_elsewhere') continued[g] += 1;
    else if (end.kind === 'unrecognized') unrecognized[r.status] = (unrecognized[r.status] ?? 0) + 1;

    if (place.entity === null) {
      const u = unplaced[g];
      u.records += 1;
      u.by_reason[place.reason] += 1;
      if (place.reason === 'state_not_vermont') outOfTown[g] += 1;
      if (place.reason === 'city_not_a_vermont_town') {
        const k = normalizeCity(r.city);
        unmatched.set(k, (unmatched.get(k) ?? 0) + 1);
      }
      if (formedYear !== null) u.formed_events += 1;
      if (endedYear !== null) {
        u.ended_events += 1;
        if (endedAdmin) u.ended_administrative_events += 1;
      }
      continue;
    }

    const town = series.get(place.entity);
    if (!town) throw new Error(`${place.entity} was placed but is not in the town list.`);
    placed[g].records += 1;
    placed[g].by[place.by] += 1;
    if (formedYear !== null) {
      const e = town.groups[g].years[String(formedYear)] as YearCounts;
      e.formed = (e.formed ?? 0) + 1;
    }
    if (endedYear !== null) {
      const e = town.groups[g].years[String(endedYear)] as YearCounts;
      e.ended = (e.ended ?? 0) + 1;
      if (endedAdmin) e.ended_administrative = (e.ended_administrative ?? 0) + 1;
    }
  }

  return {
    towns: [...series.values()],
    placed,
    unplaced,
    out_of_town_address_count: outOfTown,
    excluded_foreign: foreign,
    unusable_formation_date: unusable,
    undated_end: undated,
    continued_elsewhere: continued,
    events_outside_coverage: outside,
    unrecognized_status: unrecognized,
    unmatched_cities: [...unmatched.entries()]
      .map(([city, n]) => ({ city, records: n }))
      .sort((a, b) => b.records - a.records || a.city.localeCompare(b.city))
      .slice(0, 50),
  };
}
