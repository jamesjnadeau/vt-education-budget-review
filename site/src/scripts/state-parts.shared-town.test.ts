/**
 * The note beside /model/'s billed rate for a town more than one district bills (`sharedTownNote`,
 * `loadedTown` in state-parts.ts). The page's rate is the loaded district's alone; the town's billed
 * rate mixes in its other districts. Synthetic cases pin the words, the count (1, 2, 3 other
 * districts), the link and every case with no note; the real-data block checks every FY2026
 * district and town in combiner.json: the note shows for exactly the towns with more than one
 * district.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import type { Mode } from './adjusted-mode.ts';
import { decodeCombiner } from './combiner-share.ts';
import { isListed, nameOf, type CombinerData, type CombinerDistrict, type CombinerTown } from './combiner-view.ts';
import { claSelectOptions, planDistrictInputs } from './district-inputs.ts';
import { linkTownPick, linkedTownPick, loadedTown, sharedTownNote, stateDistrictsOf, townNoteData, type SharedTownPick } from './state-parts.ts';

const PLAIN: Mode = { kind: 'live', year: 2026, adjusted: false };
const ADJUSTED: Mode = { kind: 'live', year: 2026, adjusted: true };
const FY2027: Mode = { kind: 'live', year: 2027, adjusted: false };
const FY2025: Mode = { kind: 'live', year: 2025, adjusted: false };
const EXAMPLE: Mode = { kind: 'example' };

function district(entity: string, towns: string[]): CombinerDistrict {
  return {
    entity,
    label: entity,
    su: null,
    towns,
    adm_years: null,
    spending: null,
    state_placed_fte: null,
    poverty_185_fpl: null,
    english_learners: null,
    act84_decrease: null,
    blockers: [],
  };
}

/** A town; the State's books bill it through `stateDistricts`, by default the registry's `districts`. */
function town(label: string, districts: string[], cla: number | null = 0.9, stateDistricts: string[] | null = districts): CombinerTown {
  return { label, cla, cla_source: null, published_homestead_rate: null, districts, state_districts: stateDistricts };
}

/**
 * Pair is billed by 2 districts, Trio by 3, Quad by 4, Brook by 2 (both unions), Solo, Uplands and
 * Nocla by 1. Uplands Union's town picker lists Uplands then Brook (Nocla has no CLA, so no option).
 * Far Union is not listed on Combine districts. Lone is a member of the Dres union in the registry
 * (its only town), but the State bills Lone through its own district alone, as it bills Norwich
 * (the registry also lists the Dresden interstate union). Bare has no districts on the State's
 * books (AOE lists no row for it).
 */
const DATA: CombinerData = {
  fiscal_year: 2026,
  districts: {
    'town/solo': district('town/solo', ['town/solo']),
    'town/pair': district('town/pair', ['town/pair']),
    'town/trio': district('town/trio', ['town/trio']),
    'town/quad': district('town/quad', ['town/quad']),
    'town/lone': district('town/lone', ['town/lone']),
    'town/bare': district('town/bare', ['town/bare']),
    'ud/hi': district('ud/hi', ['town/pair', 'town/trio', 'town/quad', 'town/ub']),
    'ud/jr': district('ud/jr', ['town/trio', 'town/quad']),
    'ud/far': district('ud/far', ['town/quad']),
    'ud/dres': district('ud/dres', ['town/lone']),
    'ud/u': district('ud/u', ['town/ua', 'town/nocla', 'town/ub']),
  },
  towns: {
    'town/solo': town('Solo', ['town/solo']),
    'town/pair': town('Pair', ['town/pair', 'ud/hi']),
    'town/trio': town('Trio', ['town/trio', 'ud/hi', 'ud/jr']),
    'town/quad': town('Quad', ['town/quad', 'ud/hi', 'ud/jr', 'ud/far']),
    'town/lone': town('Lone', ['town/lone', 'ud/dres'], 0.9, ['town/lone']),
    'town/bare': town('Bare', ['town/bare'], 0.9, null),
    'town/ua': town('Uplands', ['ud/u'], 0.8),
    'town/nocla': town('Nocla', ['ud/u'], null),
    'town/ub': town('Brook', ['ud/u', 'ud/hi'], 0.7),
  },
  sus: {},
  groupings: [],
  not_listed: [{ entity: 'ud/far', why: 'interstate' }],
};

const loaded = (entity: string, year = 2026): SharedTownPick['loaded'] => ({ entity, year });
const note = (entity: string, townPick = -1, mode: Mode = PLAIN) => sharedTownNote({ mode, loaded: loaded(entity), townPick }, DATA);

describe('loadedTown: the town a loaded district’s rate is for', () => {
  it('is a one-town district’s only town, whatever the picker says', () => {
    expect(loadedTown('town/pair', -1, DATA)).toBe('town/pair');
    expect(loadedTown('town/pair', 0, DATA)).toBe('town/pair');
    expect(loadedTown('ud/far', 3, DATA)).toBe('town/quad');
  });
  it('is the picked town for a district with more than one, in the picker’s order', () => {
    const options = claSelectOptions(planDistrictInputs('ud/u', DATA).cla).map((o) => o.text);
    expect(options).toEqual(['Pick your town', 'Uplands (0.8)', 'Brook (0.7)']);
    expect(loadedTown('ud/u', 1, DATA)).toBe('town/ua');
    expect(loadedTown('ud/u', 2, DATA)).toBe('town/ub');
    expect(loadedTown('ud/hi', 2, DATA)).toBe('town/trio');
  });
  it('is null with no town picked, a hidden picker, an index past the list, or an unknown district', () => {
    expect(loadedTown('ud/u', 0, DATA)).toBeNull();
    expect(loadedTown('ud/u', -1, DATA)).toBeNull();
    expect(loadedTown('ud/u', 3, DATA)).toBeNull();
    expect(loadedTown('ud/nowhere', 1, DATA)).toBeNull();
  });
});

describe('sharedTownNote: the words', () => {
  it('one other district (n = 1)', () => {
    expect(note('town/pair')).toEqual({
      text:
        'Pair also pays school tax to another school district. The rate shown here is for this district alone. ' +
        'The rate Pair pays mixes in the other district too.',
      lead: 'To work with more than one district at a time, use',
      link: 'Combine districts',
      path: '/combiner/?y=2026&d=town%2Fpair',
    });
  });
  it('two other districts (n = 2)', () => {
    expect(note('town/trio')?.text).toBe(
      'Trio also pays school tax to 2 other school districts. The rate shown here is for this district alone. ' +
        'The rate Trio pays mixes in the other districts too.',
    );
  });
  it('three other districts (n = 3)', () => {
    expect(note('town/quad')?.text).toBe(
      'Quad also pays school tax to 3 other school districts. The rate shown here is for this district alone. ' +
        'The rate Quad pays mixes in the other districts too.',
    );
  });
  it('counts the districts other than the loaded one, for a union and its picked town too', () => {
    expect(note('ud/hi', 2)?.text).toContain('Trio also pays school tax to 2 other school districts.');
    expect(note('ud/u', 2)?.text).toContain('Brook also pays school tax to another school district.');
  });
  it('has no straight apostrophe, no number for the town’s rate, and nothing about the law or savings', () => {
    for (const n of [note('town/pair'), note('town/trio'), note('town/quad')]) {
      const words = `${n?.text} ${n?.lead} ${n?.link}`;
      expect(words).not.toMatch(/'/);
      expect(words).not.toMatch(/\$|\d\.\d/);
      expect(words).not.toMatch(/\b(law|legal|savings?|real rate|official)\b/i);
    }
  });
});

describe('sharedTownNote: the link to Combine districts', () => {
  it('picks the loaded district there when Combine districts lists it', () => {
    expect(note('ud/hi', 2)?.path).toBe('/combiner/?y=2026&d=ud%2Fhi');
    const query = note('ud/u', 2)!.path.replace('/combiner/', '');
    expect(decodeCombiner(query, new Set(Object.keys(DATA.districts))).state).toMatchObject({ year: 2026, districts: ['ud/u'] });
  });
  it('is plain /combiner/ for a district it does not list', () => {
    expect(note('ud/far')?.path).toBe('/combiner/');
  });
});

describe('sharedTownNote: no note', () => {
  it('for a town only one district bills', () => {
    expect(note('town/solo')).toBeNull();
    expect(note('ud/u', 1)).toBeNull();
  });
  it('for a town the registry lists 2 districts for but the State bills through one (as Norwich), loaded as either', () => {
    expect(DATA.towns['town/lone']!.districts).toHaveLength(2);
    expect(note('town/lone')).toBeNull();
    expect(note('ud/dres')).toBeNull();
  });
  it('for a town the State lists no districts for, or data from before the State’s list', () => {
    expect(note('town/bare')).toBeNull();
    const { state_districts: _gone, ...older } = DATA.towns['town/pair']!;
    expect(sharedTownNote({ mode: PLAIN, loaded: loaded('town/pair'), townPick: -1 }, { ...DATA, towns: { ...DATA.towns, 'town/pair': older } })).toBeNull();
  });
  it('counts the other districts on the State’s books, not the registry’s', () => {
    const fewer: CombinerData = { ...DATA, towns: { ...DATA.towns, 'town/quad': town('Quad', ['town/quad', 'ud/hi', 'ud/jr', 'ud/far'], 0.9, ['town/quad', 'ud/hi']) } };
    expect(sharedTownNote({ mode: PLAIN, loaded: loaded('town/quad'), townPick: -1 }, fewer)?.text).toContain('Quad also pays school tax to another school district.');
    expect(sharedTownNote({ mode: PLAIN, loaded: loaded('ud/far'), townPick: -1 }, fewer)).toBeNull();
  });
  it('for a district with more than one town and none picked', () => {
    expect(note('ud/u', 0)).toBeNull();
    expect(note('ud/u', -1)).toBeNull();
    expect(note('ud/hi', 0)).toBeNull();
  });
  it('outside FY2026: FY2027, FY2025 and the example', () => {
    expect(note('town/pair', -1, FY2027)).toBeNull();
    expect(note('town/pair', -1, FY2025)).toBeNull();
    expect(note('town/pair', -1, EXAMPLE)).toBeNull();
  });
  it('shows in FY2026 adjusted as in FY2026', () => {
    expect(note('town/pair', -1, ADJUSTED)).toEqual(note('town/pair', -1, PLAIN));
  });
  it('with no district loaded ("Type my own", the example card), or one loaded for another year', () => {
    expect(sharedTownNote({ mode: PLAIN, loaded: null, townPick: -1 }, DATA)).toBeNull();
    expect(sharedTownNote({ mode: PLAIN, loaded: loaded('town/pair', 2025), townPick: -1 }, DATA)).toBeNull();
    expect(sharedTownNote({ mode: FY2027, loaded: loaded('town/pair', 2027), townPick: -1 }, DATA)).toBeNull();
  });
  it('for data of another year, an unknown district, or a town whose list does not name the district', () => {
    expect(sharedTownNote({ mode: PLAIN, loaded: loaded('town/pair'), townPick: -1 }, { ...DATA, fiscal_year: 2027 })).toBeNull();
    expect(note('ud/nowhere', 1)).toBeNull();
    const odd: CombinerData = { ...DATA, towns: { ...DATA.towns, 'town/pair': town('Pair', ['ud/hi', 'ud/jr']) } };
    expect(sharedTownNote({ mode: PLAIN, loaded: loaded('town/pair'), townPick: -1 }, odd)).toBeNull();
  });
});

describe('linkTownPick: the town picker a shared link opens on (the link carries the CLA box, not the picker)', () => {
  it('is -1 (no picker) for a one-town district, whatever the box says', () => {
    expect(linkTownPick('town/pair', '0.9', DATA)).toBe(-1);
    expect(linkTownPick('town/pair', '', DATA)).toBe(-1);
    expect(linkTownPick('town/pair', '0.5', DATA)).toBe(-1);
  });
  it('is the option whose CLA is the box’s, read as a number', () => {
    expect(linkTownPick('ud/u', '0.8', DATA)).toBe(1);
    expect(linkTownPick('ud/u', '0.7', DATA)).toBe(2);
    expect(linkTownPick('ud/u', ' 0.70 ', DATA)).toBe(2);
  });
  it('is 0 ("Pick your town") for a blank box or a CLA no town has', () => {
    expect(linkTownPick('ud/u', '', DATA)).toBe(0);
    expect(linkTownPick('ud/u', '0.95', DATA)).toBe(0);
    expect(linkTownPick('ud/u', 'abc', DATA)).toBe(0);
  });
  it('is -1 for an unknown district or one with no CLA published (the picker stays hidden)', () => {
    expect(linkTownPick('ud/nowhere', '0.8', DATA)).toBe(-1);
    const none: CombinerData = { ...DATA, districts: { ...DATA.districts, 'ud/none': district('ud/none', ['town/nocla', 'town/missing']) } };
    expect(linkTownPick('ud/none', '0.8', none)).toBe(-1);
  });
});

describe('linkedTownPick: what sharedTownNote reads on a page opened on a link', () => {
  it('loads the adopted district for FY2026 with the link’s town', () => {
    expect(linkedTownPick(PLAIN, 'ud/u', '0.7', DATA)).toEqual({ mode: PLAIN, loaded: { entity: 'ud/u', year: 2026 }, townPick: 2 });
    expect(linkedTownPick(ADJUSTED, 'town/pair', '', DATA)).toEqual({ mode: ADJUSTED, loaded: { entity: 'town/pair', year: 2026 }, townPick: -1 });
  });
  it('loads nothing when the open adopted no district', () => {
    expect(linkedTownPick(PLAIN, null, '0.7', DATA)).toEqual({ mode: PLAIN, loaded: null, townPick: -1 });
  });
  it('gives the note for a picked shared town, and none with no town picked or a town one district bills', () => {
    expect(sharedTownNote(linkedTownPick(PLAIN, 'ud/u', '0.7', DATA), DATA)?.text).toContain('Brook also pays school tax to another school district.');
    expect(sharedTownNote(linkedTownPick(PLAIN, 'ud/u', '', DATA), DATA)).toBeNull();
    expect(sharedTownNote(linkedTownPick(PLAIN, 'ud/u', '0.8', DATA), DATA)).toBeNull();
    expect(sharedTownNote(linkedTownPick(FY2027, 'town/pair', '0.9', DATA), DATA)).toBeNull();
  });
});

describe('townNoteData: the part of combiner.json the note reads', () => {
  it('gives the same picks and notes as the whole file, and leaves the other figures blank', () => {
    const part = townNoteData(DATA);
    for (const entity of Object.keys(DATA.districts)) {
      for (const cla of ['', '0.7', '0.8', '0.9']) {
        expect(linkTownPick(entity, cla, part)).toBe(linkTownPick(entity, cla, DATA));
        for (const mode of [PLAIN, ADJUSTED, FY2027]) {
          const pick = linkedTownPick(mode, entity, cla, DATA);
          expect(sharedTownNote(pick, part)).toEqual(sharedTownNote(pick, DATA));
        }
      }
    }
    expect(part.sus).toEqual({});
    expect(part.not_listed).toEqual([{ entity: 'ud/far', why: '' }]);
    expect(Object.values(part.towns).every((t) => t.cla_source === null)).toBe(true);
  });
  it('keeps each town’s published homestead rate and the State’s districts (the State’s-rate line reads them)', () => {
    const rated: CombinerData = { ...DATA, towns: { ...DATA.towns, 'town/solo': { ...DATA.towns['town/solo']!, published_homestead_rate: 1.2345 } } };
    const part = townNoteData(rated);
    expect(part.towns['town/solo']!.published_homestead_rate).toBe(1.2345);
    expect(part.towns['town/lone']!.state_districts).toEqual(['town/lone']);
    expect(part.towns['town/bare']!.state_districts).toBeNull();
    for (const [slug, t] of Object.entries(rated.towns)) {
      expect(stateDistrictsOf(slug, part), slug).toEqual(stateDistrictsOf(slug, rated));
      expect(part.towns[slug]!.published_homestead_rate, slug).toBe(t.published_homestead_rate);
    }
  });
});

const HERE = dirname(fileURLToPath(import.meta.url));
const COMBINER = join(HERE, '..', 'generated', 'combiner.json');

describe.skipIf(!existsSync(COMBINER))('sharedTownNote over every FY2026 district and town (combiner.json)', () => {
  const data = (existsSync(COMBINER) ? JSON.parse(readFileSync(COMBINER, 'utf8')) : null) as CombinerData;

  /** Every (district, town) a load can show: a one-town district's town; each option of a town picker. */
  function picks(): Array<{ entity: string; town: string; townPick: number }> {
    const out: Array<{ entity: string; town: string; townPick: number }> = [];
    for (const [entity, d] of Object.entries(data.districts)) {
      if (d.towns.length === 1) {
        out.push({ entity, town: d.towns[0]!, townPick: -1 });
        continue;
      }
      const options = claSelectOptions(planDistrictInputs(entity, data).cla);
      for (let i = 1; i < options.length; i += 1) {
        const town = loadedTown(entity, i, data);
        if (town === null) throw new Error(`${entity}: option ${i} names no town`);
        // The index names the town the option shows.
        expect(options[i]!.text.startsWith(`${nameOf(town, data)} (`)).toBe(true);
        out.push({ entity, town, townPick: i });
      }
    }
    return out;
  }

  it('shows the note for exactly the towns the State bills through more than one district (42 towns, 90 district-town picks)', () => {
    expect(data.fiscal_year).toBe(2026);
    const shared = new Set(Object.keys(data.towns).filter((t) => (stateDistrictsOf(t, data)?.length ?? 0) > 1));
    const noted = new Set<string>();
    let notedPicks = 0;
    for (const p of picks()) {
      const n = sharedTownNote({ mode: PLAIN, loaded: { entity: p.entity, year: 2026 }, townPick: p.townPick }, data);
      expect(n !== null, `${p.entity} / ${p.town}`).toBe(shared.has(p.town));
      if (n === null) continue;
      notedPicks += 1;
      noted.add(p.town);
      const others = stateDistrictsOf(p.town, data)!.length - 1;
      expect(n.text.startsWith(`${nameOf(p.town, data)} also pays school tax to ${others === 1 ? 'another school district' : `${others} other school districts`}.`)).toBe(true);
      expect(n.path).toBe(isListed(p.entity, data) ? `/combiner/?y=2026&d=${encodeURIComponent(p.entity)}` : '/combiner/');
      // No FY2027 note for the same pick.
      expect(sharedTownNote({ mode: FY2027, loaded: { entity: p.entity, year: 2026 }, townPick: p.townPick }, data)).toBeNull();
    }
    expect([...noted].sort()).toEqual([...shared].sort());
    expect(noted.size).toBe(42);
    expect(notedPicks).toBe(90);
  });

  it('the registry lists 44 shared towns; the note was wrong for 2 (Fairfield, Norwich) and is kept for the other 42', () => {
    const registryShared = Object.keys(data.towns).filter((t) => data.towns[t]!.districts.length > 1);
    const stateShared = registryShared.filter((t) => (stateDistrictsOf(t, data)?.length ?? 0) > 1);
    expect(registryShared).toHaveLength(44);
    expect(stateShared).toHaveLength(42);
    expect(registryShared.filter((t) => !stateShared.includes(t))).toEqual(['town/fairfield', 'town/norwich']);
  });

  it('Norwich (the State bills it through its own district; the registry also lists Dresden) and Milton have no note', () => {
    expect(data.towns['town/norwich']!.districts).toEqual(['town/norwich', 'ud/dresden-interstate-union-school']);
    expect(stateDistrictsOf('town/norwich', data)).toEqual(['town/norwich']);
    expect(sharedTownNote({ mode: PLAIN, loaded: { entity: 'town/norwich', year: 2026 }, townPick: -1 }, data)).toBeNull();
    expect(sharedTownNote({ mode: PLAIN, loaded: { entity: 'town/milton', year: 2026 }, townPick: -1 }, data)).toBeNull();
  });

  it('Maple Run: no note with Fairfield picked (the State bills Fairfield through Maple Run alone); the note for a true shared town', () => {
    const options = claSelectOptions(planDistrictInputs('ud/maple-run-57', data).cla);
    const fairfield = options.findIndex((o) => o.text.startsWith('Fairfield ('));
    expect(fairfield).toBeGreaterThan(0);
    expect(sharedTownNote({ mode: PLAIN, loaded: { entity: 'ud/maple-run-57', year: 2026 }, townPick: fairfield }, data)).toBeNull();
    expect(sharedTownNote({ mode: PLAIN, loaded: { entity: 'town/rockingham', year: 2026 }, townPick: -1 }, data)).toEqual({
      text:
        'Rockingham also pays school tax to another school district. The rate shown here is for this district alone. ' +
        'The rate Rockingham pays mixes in the other district too.',
      lead: 'To work with more than one district at a time, use',
      link: 'Combine districts',
      path: '/combiner/?y=2026&d=town%2Frockingham',
    });
  });
});
