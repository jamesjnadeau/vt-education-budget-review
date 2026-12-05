/**
 * Joins Census county subdivisions (decennial, ACS, PEP) to registry towns.
 *
 * Reuses `joinToRegistry` from gazetteer.ts, so the cosmetic spelling rules
 * and the Bennington/Bradford/Barton district rule are the same ones the
 * land-area import uses. This adds the two things a MULTI-YEAR join needs:
 *
 *  - The API's NAME is "Plymouth town, Windsor County, Vermont"; the Gazetteer's
 *    is "Plymouth town". `shortName` drops the county and state.
 *
 *  - RESPELLED TOWNS. Three towns changed the spelling of their name, and the
 *    GEOID changed with it in the same files that changed the spelling, so a
 *    plain GEOID join across censuses silently loses them (and a name join
 *    against today's registry loses the old spellings):
 *
 *       Ferrisburg  5000126275 -> Ferrisburgh 5000126300   (2000 -> 2010)
 *       Alburg      5001300700 -> Alburgh     5001300860   (2010 -> 2020)
 *       Enosburg    5001123875 -> Enosburgh   5001124050   (2010 -> 2020)
 *
 *    The registry holds the current spelling, so the OLD geoids are mapped to
 *    the current name before joining. Explicit by GEOID, never inferred, so no
 *    other name can ride in on this. The current geoids join by name unchanged.
 *
 * A subdivision that still does not join comes back with `entity: null`. The
 * caller reports it by name; nothing here drops it.
 */

import { joinToRegistry } from './gazetteer.ts';
import type { RegistryEntity } from '../registry/types.ts';

/** Old GEOID -> the name the registry knows the town by today. */
export const RENAMED_SUBDIVISIONS: ReadonlyMap<string, string> = new Map([
  ['5000126275', 'Ferrisburgh town'],
  ['5001300700', 'Alburgh town'],
  ['5001123875', 'Enosburgh town'],
]);

export interface Subdivision {
  readonly geoid: string;
  /** As the source published it, with or without ", County, Vermont". */
  readonly name: string;
}

export interface JoinedSubdivision extends Subdivision {
  readonly entity: string | null;
}

/** "Plymouth town, Windsor County, Vermont" -> "Plymouth town". */
export function shortName(name: string): string {
  return (name.split(',')[0] ?? name).trim();
}

export function joinSubdivisions(
  subdivisions: readonly Subdivision[],
  registry: ReadonlyMap<string, RegistryEntity>,
): JoinedSubdivision[] {
  const joined = joinToRegistry(
    subdivisions.map((s) => ({
      usps: 'VT',
      geoid: s.geoid,
      name: RENAMED_SUBDIVISIONS.get(s.geoid) ?? shortName(s.name),
      landAreaSqMi: 0,
      waterAreaSqMi: 0,
    })),
    registry,
  );
  return subdivisions.map((s, i) => ({ ...s, entity: joined.towns[i]?.entity ?? null }));
}
