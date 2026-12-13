/**
 * Which districts the FY2026 table and the SU line show, and where each town sits.
 * Every district in an SU gets a header row (spec goal 3: each district's own effect
 * appears). A town sits under its first district; a district none of whose towns put
 * it first still shows its own header.
 */
import type { DistrictCopy, TownCopy } from './ltwadm-copy.ts';

export interface GroupTown extends TownCopy {
  entity: string;
  su: string;
  districts: string[];
}
export interface GroupDistrict extends DistrictCopy {
  entity: string;
  su: string;
}

export interface TableGroup<T extends GroupTown, D extends GroupDistrict> {
  su: string;
  districts: { slug: string; info: D | null; towns: T[] }[];
}

/**
 * SU, then district, then town. `name` is the display name used to sort. The empty slug holds towns
 * no district serves (the unorganized towns and gores); it has no header row.
 */
export function tableGroups<T extends GroupTown, D extends GroupDistrict>(
  towns: readonly T[],
  districts: readonly D[],
  name: (slug: string) => string,
): TableGroup<T, D>[] {
  const byName = (a: string, b: string) => name(a).localeCompare(name(b));
  const primary = (t: T) => t.districts[0] ?? '';
  const info = new Map(districts.map((d) => [d.entity, d]));
  const sus = [...new Set([...towns.map((t) => t.su), ...districts.map((d) => d.su)])].sort(byName);
  return sus.map((su) => {
    const inSu = towns.filter((t) => t.su === su);
    const slugs = [...new Set([...inSu.map(primary), ...districts.filter((d) => d.su === su).map((d) => d.entity)])].sort(byName);
    return {
      su,
      districts: slugs.map((slug) => ({
        slug,
        info: info.get(slug) ?? null,
        towns: inSu.filter((t) => primary(t) === slug).sort((a, b) => byName(a.entity, b.entity)),
      })),
    };
  });
}

export interface SuDistrictLine<T extends GroupTown, D extends GroupDistrict> {
  district: D;
  /** Every town in this SU that pays into the district, first district or not. */
  towns: T[];
  /** Other districts those towns also pay into, in sorted order. */
  alsoIn: string[];
}

/** Every district in one SU, with the towns that pay into it and the other districts they also pay into. */
export function suDistrictLines<T extends GroupTown, D extends GroupDistrict>(
  su: string,
  towns: readonly T[],
  districts: readonly D[],
  name: (slug: string) => string,
): SuDistrictLine<T, D>[] {
  return districts
    .filter((d) => d.su === su)
    .map((district) => {
      const mine = towns.filter((t) => t.su === su && t.districts.includes(district.entity));
      const alsoIn = [...new Set(mine.flatMap((t) => t.districts).filter((s) => s !== district.entity))].sort((a, b) =>
        name(a).localeCompare(name(b)),
      );
      return { district, towns: mine, alsoIn };
    })
    .sort((a, b) => name(a.district.entity).localeCompare(name(b.district.entity)));
}

/** Said on an SU line when some of a district's towns also pay into other districts. */
export function alsoPaysNote(otherNames: readonly string[]): string | null {
  if (otherNames.length === 0) return null;
  return `Includes towns that also pay into ${otherNames.join(' and ')}.`;
}

/** Said on a header row for a district none of whose towns are listed under it. */
export const TOWNS_LISTED_ELSEWHERE = 'Its towns are listed under the other district they pay into.';
