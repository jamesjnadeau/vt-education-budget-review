/**
 * The 11 places the combiner does not list (owner rulings Q28, Q29, Q32, 2026-12-19). None has a
 * school district budget of its own, so none can be combined. Their district records stay in
 * combiner.json, because /model/, /su/ and /my/ read them; the combiner's own lists skip them and
 * the page says why in one line.
 *
 * - no_town_government: unorganized towns and gores (Averill, Avery's Gore, Glastenbury, Lewis,
 *   Warner's Grant, Warren's Grant), Somerset (disincorporated 1937) and Ferdinand (never organized).
 * - part_of_another_district: Fairfield's schools are part of the Maple Run unified district.
 * - out_of_state: Orford is a New Hampshire town (Rivendell Interstate).
 * - interstate: Dresden is the school district Norwich shares with Hanover, New Hampshire. Norwich's
 *   own FY2026 EdSpend figure covers its share of Dresden (traced for Q41; see
 *   docs/superpowers/plans/2026-12-19-combinable-districts.md, P2 findings).
 */

export type NotListedWhy = 'no_town_government' | 'part_of_another_district' | 'out_of_state' | 'interstate';

export interface NotListedPlace {
  readonly entity: string;
  readonly why: NotListedWhy;
  /** The district this place's schools are part of (only for `part_of_another_district`). */
  readonly part_of?: string;
}

export const NOT_LISTED: ReadonlyArray<NotListedPlace> = [
  { entity: 'town/averill', why: 'no_town_government' },
  { entity: 'town/averys-gore', why: 'no_town_government' },
  { entity: 'town/ferdinand', why: 'no_town_government' },
  { entity: 'town/glastenbury', why: 'no_town_government' },
  { entity: 'town/lewis', why: 'no_town_government' },
  { entity: 'town/somerset', why: 'no_town_government' },
  { entity: 'town/warners-grant', why: 'no_town_government' },
  { entity: 'town/warrens-grant', why: 'no_town_government' },
  { entity: 'town/fairfield', why: 'part_of_another_district', part_of: 'ud/maple-run-57' },
  { entity: 'town/orford-nh', why: 'out_of_state' },
  { entity: 'ud/dresden-interstate-union-school', why: 'interstate' },
];
