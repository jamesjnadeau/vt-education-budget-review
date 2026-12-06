/**
 * Census 2020 ZCTA <-> county subdivision relationship file, parsed, and the
 * rule that decides which ZIPs count toward which town.
 *
 * THE FILE CARRIES LAND AREA ONLY. `AREALAND_PART` is the square metres of
 * land where a ZCTA and a county subdivision overlap. There is no population
 * or housing-unit share anywhere in it (that needs the block-level file). So
 * the share this module computes is the share of the ZIP's LAND AREA that lies
 * inside the town. The plan called it `share_of_zip_pop`; it is not one, and
 * the field here is named for what it is, `share_of_zip_area`. A ZIP that is
 * mostly empty forest in one town and mostly houses in another is the case
 * where area and population shares disagree, and nothing in this file can say.
 *
 * ZCTAs are the Bureau's approximation of ZIP Code areas. Most delivery ZIPs
 * have one; PO-box-only and single-building ZIPs do not. The caller lists the
 * ZIPs that appear in the business file with no ZCTA here.
 */

/** A ZIP counts toward a town only if at least this share of its land is inside it. */
export const MIN_ZIP_SHARE = 0.8;

export class RelationshipParseError extends Error {}

export interface RelationshipRow {
  readonly zcta: string;
  readonly zctaLandM2: number;
  readonly cousubGeoid: string;
  readonly cousubName: string;
  readonly cousubLandM2: number;
  readonly partLandM2: number;
}

const REQUIRED = [
  'GEOID_ZCTA5_20',
  'AREALAND_ZCTA5_20',
  'GEOID_COUSUB_20',
  'NAMELSAD_COUSUB_20',
  'AREALAND_COUSUB_20',
  'AREALAND_PART',
] as const;

/**
 * Vermont rows of the national relationship file.
 *
 * Columns are found by name: a column inserted upstream would otherwise read
 * water area as land without anything failing. The first header cell carries a
 * UTF-8 byte-order mark in the published file. Rows with no ZCTA (subdivision
 * land outside every ZCTA) and rows outside Vermont (GEOID not starting `50`)
 * are skipped.
 */
export function parseRelationship(text: string): RelationshipRow[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.length > 0);
  const header = (lines[0] ?? '').split('|').map((c) => c.trim());
  const at: Record<string, number> = {};
  for (const name of REQUIRED) {
    const i = header.indexOf(name);
    if (i < 0) {
      throw new RelationshipParseError(
        `The relationship file has no ${name} column. Columns present: ${header.join(', ')}. ` +
          `Do not fall back to positions -- a shifted column would put water area where land area belongs.`,
      );
    }
    at[name] = i;
  }

  const rows: RelationshipRow[] = [];
  for (const line of lines.slice(1)) {
    const f = line.split('|');
    const geoid = (f[at['GEOID_COUSUB_20'] as number] ?? '').trim();
    const zcta = (f[at['GEOID_ZCTA5_20'] as number] ?? '').trim();
    if (!geoid.startsWith('50') || zcta === '') continue;
    const zctaLand = Number(f[at['AREALAND_ZCTA5_20'] as number]);
    const part = Number(f[at['AREALAND_PART'] as number]);
    const townLand = Number(f[at['AREALAND_COUSUB_20'] as number]);
    if (![zctaLand, part, townLand].every(Number.isFinite)) {
      throw new RelationshipParseError(`Row ${zcta}/${geoid} has a non-numeric land area.`);
    }
    rows.push({
      zcta,
      zctaLandM2: zctaLand,
      cousubGeoid: geoid,
      cousubName: (f[at['NAMELSAD_COUSUB_20'] as number] ?? '').trim(),
      cousubLandM2: townLand,
      partLandM2: part,
    });
  }
  return rows;
}

export interface TownShare {
  readonly geoid: string;
  /** Null where the subdivision has no registry town (a gore or grant). */
  readonly entity: string | null;
  readonly name: string;
  readonly area_inside_m2: number;
  /** Land area of the ZIP inside this town, as a share of the ZIP's whole land area. */
  readonly share_of_zip_area: number;
}

/**
 * For each ZIP, the towns it touches and how much of the ZIP is in each.
 * `entityByGeoid` comes from the registry join; a geoid missing from it is
 * treated as having no registry town.
 */
export function zctaToTown(
  rows: readonly RelationshipRow[],
  entityByGeoid: ReadonlyMap<string, string | null>,
): Map<string, TownShare[]> {
  const out = new Map<string, TownShare[]>();
  for (const r of rows) {
    const list = out.get(r.zcta) ?? [];
    list.push({
      geoid: r.cousubGeoid,
      entity: entityByGeoid.get(r.cousubGeoid) ?? null,
      name: r.cousubName,
      area_inside_m2: r.partLandM2,
      share_of_zip_area: r.zctaLandM2 > 0 ? r.partLandM2 / r.zctaLandM2 : 0,
    });
    out.set(r.zcta, list);
  }
  return out;
}

export interface ZipShare {
  readonly zip: string;
  readonly share_of_zip_area: number;
}

export interface TownZips {
  readonly geoid: string;
  readonly entity: string | null;
  readonly name: string;
  /** ZIPs at least `minShare` inside this town: their establishments are the town's. */
  readonly included: ZipShare[];
  /** Every other ZIP that touches the town, with how much of it is inside. Listed, never dropped. */
  readonly excluded: ZipShare[];
}

/**
 * Applies the 80 percent rule: a ZIP counts toward a town only when at least
 * `minShare` of the ZIP's land is inside that town. Everything else it
 * touches is listed as excluded with its share, so a reader can see what was
 * left out and how close it came. Keyed by county-subdivision geoid.
 */
export function assignZipsToTowns(
  shares: ReadonlyMap<string, readonly TownShare[]>,
  minShare: number = MIN_ZIP_SHARE,
): Map<string, TownZips> {
  const out = new Map<string, { geoid: string; entity: string | null; name: string; included: ZipShare[]; excluded: ZipShare[] }>();
  for (const zip of [...shares.keys()].sort()) {
    for (const s of shares.get(zip) ?? []) {
      let t = out.get(s.geoid);
      if (!t) {
        t = { geoid: s.geoid, entity: s.entity, name: s.name, included: [], excluded: [] };
        out.set(s.geoid, t);
      }
      (s.share_of_zip_area >= minShare ? t.included : t.excluded).push({
        zip,
        share_of_zip_area: s.share_of_zip_area,
      });
    }
  }
  return out;
}
