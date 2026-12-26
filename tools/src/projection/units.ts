/**
 * The places a projection is made for.
 *
 * The birth reports and AOE do not split Vermont the same way. AOE counts
 * students separately for some villages (North Bennington, Orleans, Wells
 * River) whose births are in their town's row, and Essex Junction's births were
 * in Essex's row until 2022. Those places are projected together as one unit.
 * The rest of the list is one place with two spellings.
 */

/** AOE town slug (no `town/`) to unit. A slug not listed is its own unit. */
export const UNIT_ALIASES: Readonly<Record<string, string>> = {
  'barton-id': 'barton',
  'orleans-id': 'barton',
  'bennington-id': 'bennington',
  'north-bennington': 'bennington',
  'bradford-id': 'bradford',
  'essex-town': 'essex',
  'essex-junction': 'essex',
  'isle-lamotte': 'isle-la-motte',
  'mt-holly': 'mount-holly',
  'mt-tabor': 'mount-tabor',
  'underhill-town': 'underhill',
  'wells-river': 'newbury',
};

/** The unit a town belongs to, from `town/x` or `x`. */
export function unitOf(town: string): string {
  const slug = town.replace(/^town\//, '');
  return UNIT_ALIASES[slug] ?? slug;
}
