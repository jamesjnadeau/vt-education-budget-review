/**
 * Scenario <-> URL translation for Funding & Taxes' shareable links.
 *
 * Every field on the what-if form is a value the reader is supposing about a
 * district, so a shareable link is just those values written into the URL. This
 * module owns two things and nothing else: the map from each form field's DOM id
 * to a short, readable query-parameter name, and the pure encode/decode/build
 * functions over that map. It touches no DOM, so it is unit-tested directly; the
 * island (model-tool.ts) is thin glue that reads the form into a Scenario and
 * writes a decoded Scenario back into the form -- the same shape as the
 * statewide-average helper.
 *
 * Design rules, all enforced by tests:
 *   - Only non-empty values are encoded. A blank field is left out of the URL,
 *     so a shared link never asserts a value the sharer did not enter, and a
 *     decoded link never overwrites a field the link did not carry.
 *   - Unknown params are ignored on decode, so the tool tolerates tracking
 *     params, hand edits, or params from a later version.
 *   - Param names are readable and hand-editable, and decoupled from the DOM ids
 *     so a future id rename need not break existing links (update the registry).
 *   - A field filled from a "use suggestion" checkbox is an estimate, not a
 *     reported figure. The `est` param lists those fields by param name, so a
 *     shared link keeps them labeled as estimates. A field filled with a
 *     range's lower limit is listed in `est_low` instead.
 */

import { rowId, rowNumbers, rowParam } from './small-school-rows.ts';

/** A form field's value, keyed by its DOM element id. */
export type Scenario = Record<string, string>;

/** One shareable field: its DOM element id and the URL query key it maps to. */
export interface ShareField {
  readonly id: string;
  readonly param: string;
}

// The order here is the order params appear in the URL. parameter-mode leads so
// the fiscal year / example choice is the first thing a reader sees in the link;
// the loaded district follows it (plan 2026-12-20-model-matches-state, Task 9:
// owner's decision Q3, so a link can show the State's figures the sharer saw).
// Every id below is an existing element id in site/src/components/ModelWizardPage.astro,
// except small-school rows 2..10, which exist only once the page script has added them.
/**
 * The student-counts switch on the foundation page (a hidden box in StudentSource.astro): the district
 * whose projection the new formula runs on, blank on today's counts. It names the district because a
 * link carries `district` only while the State's FY2026 parts are in use (`linkScenario`).
 */
export const SHARE_PROJECTION_ID = 'student-projection';

export const SHARE_FIELDS: readonly ShareField[] = [
  { id: 'parameter-mode', param: 'mode' },
  { id: 'load-entity', param: 'district' },
  { id: 'prek-1', param: 'prek1' },
  { id: 'k5-1', param: 'k5_1' },
  { id: 'g68-1', param: 'g68_1' },
  { id: 'g912-1', param: 'g912_1' },
  { id: 'prek-2', param: 'prek2' },
  { id: 'k5-2', param: 'k5_2' },
  { id: 'g68-2', param: 'g68_2' },
  { id: 'g912-2', param: 'g912_2' },
  { id: 'state-placed', param: 'state_placed' },
  { id: 'econ', param: 'econ' },
  { id: 'el', param: 'el' },
  { id: 'econ-prior', param: 'econ_prior' },
  { id: 'el-prior', param: 'el_prior' },
  { id: 'density', param: 'density' },
  { id: 'small-school-name', param: 'school' },
  { id: 'small-school-enrollment', param: 'enrollment' },
  ...rowNumbers()
    .slice(1)
    .flatMap((n) => [
      { id: rowId('small-school-name', n), param: rowParam('school', n) },
      { id: rowId('small-school-enrollment', n), param: rowParam('enrollment', n) },
    ]),
  { id: 'spending', param: 'spending' },
  { id: 'cla', param: 'cla' },
  { id: 'capital-reserve', param: 'capital_reserve' },
  { id: 'bond-exclusion', param: 'bond_exclusion' },
  { id: 'act84-decrease', param: 'act84_decrease' },
  { id: 'statewide-avg', param: 'statewide_avg' },
  { id: SHARE_PROJECTION_ID, param: 'proj' },
  // The foundation compare card's three boxes (outside the form; see EXTRA_BOXES in wizard/boxes.ts).
  { id: 'fy2025-spending', param: 'fy2025_spending' },
  { id: 'foundation-rate', param: 'foundation_rate' },
  { id: 'foundation-yield', param: 'foundation_yield' },
  // The AIR card's typed counts (special education tiers and CTE; outside the form, see components/AirCard.astro).
  { id: 'air-sped-low', param: 'air_sped_low' },
  { id: 'air-sped-medium', param: 'air_sped_medium' },
  { id: 'air-sped-high', param: 'air_sped_high' },
  { id: 'air-sped-very-high', param: 'air_sped_very_high' },
  { id: 'air-cte-standard', param: 'air_cte_standard' },
  { id: 'air-cte-high', param: 'air_cte_high' },
];

/**
 * Encode a scenario into a query string (no leading '?'), one param per
 * non-empty field, in SHARE_FIELDS order. URLSearchParams handles escaping.
 */
export function encodeScenario(
  scenario: Scenario,
  estimated: ReadonlySet<string> = new Set(),
  lowerLimits: ReadonlySet<string> = new Set(),
): string {
  const params = new URLSearchParams();
  const estimatedParams: string[] = [];
  const lowerLimitParams: string[] = [];
  for (const { id, param } of SHARE_FIELDS) {
    const value = scenario[id];
    if (value === undefined || value.trim() === '') continue;
    params.set(param, value);
    if (lowerLimits.has(id)) lowerLimitParams.push(param);
    else if (estimated.has(id)) estimatedParams.push(param);
  }
  if (estimatedParams.length > 0) params.set(ESTIMATED_PARAM, estimatedParams.join(','));
  if (lowerLimitParams.length > 0) params.set(LOWER_LIMIT_PARAM, lowerLimitParams.join(','));
  return params.toString();
}

/** The query key listing the fields that hold an estimate rather than a reported figure. */
export const ESTIMATED_PARAM = 'est';
/** The query key listing the fields that hold a range's lower limit. */
export const LOWER_LIMIT_PARAM = 'est_low';

/** The district picker's DOM id: the one shared field that is a choice of district, not a box. */
export const SHARE_DISTRICT_ID = 'load-entity';

/**
 * The scenario without its district: what a link opens as when its district has no published
 * parts (the link then opens as it did before links carried the district), and what counts as
 * choices on the report page (a district alone is not one).
 */
export function withoutDistrict(scenario: Scenario): Scenario {
  const { [SHARE_DISTRICT_ID]: _district, ...rest } = scenario;
  return rest;
}

/**
 * The DOM ids a query string marks as estimates (or, with LOWER_LIMIT_PARAM,
 * as lower limits), in SHARE_FIELDS order. Only fields the query also carries
 * a value for count; unknown names are dropped.
 */
export function decodeEstimated(query: string, key: string = ESTIMATED_PARAM): Set<string> {
  const params = new URLSearchParams(query);
  const names = new Set((params.get(key) ?? '').split(',').map((n) => n.trim()));
  const ids = new Set<string>();
  for (const { id, param } of SHARE_FIELDS) {
    if (names.has(param) && (params.get(param) ?? '').trim() !== '') ids.add(id);
  }
  return ids;
}

/**
 * Decode a query string (with or without a leading '?') into a scenario keyed by
 * DOM id, including only recognized, non-empty params. Unknown params are dropped.
 */
export function decodeScenario(query: string): Scenario {
  const params = new URLSearchParams(query);
  const scenario: Scenario = {};
  for (const { id, param } of SHARE_FIELDS) {
    const value = params.get(param);
    if (value !== null && value.trim() !== '') scenario[id] = value;
  }
  return scenario;
}

/** Build a full shareable URL from a base (origin + pathname) and a scenario. */
export function shareUrl(
  base: string,
  scenario: Scenario,
  estimated?: ReadonlySet<string>,
  lowerLimits?: ReadonlySet<string>,
): string {
  const query = encodeScenario(scenario, estimated, lowerLimits);
  return query === '' ? base : `${base}?${query}`;
}
