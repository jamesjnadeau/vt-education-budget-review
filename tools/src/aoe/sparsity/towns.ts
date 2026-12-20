/**
 * Registry town entity -> the AOE sparsity workbook's municipality name.
 *
 * The workbook names towns the Census way ("Saint Albans City", "Mount
 * Holly"); the registry slugs them the AOE way (`town/st-albans-city`,
 * `town/mt-holly`). Only spelling differences are normalised; every other
 * difference is an explicit entry below, so no town can ride in on a guess.
 * In particular `town/warrens-grant` is NOT matched to "Warren's gore":
 * Vermont also has a Warner's Grant, and that is the pair where a fuzzy match
 * would attach one unorganised place's people to another's name.
 */

/** Registry towns whose slug is not the workbook's name. */
export const SPARSITY_TOWN_ALIASES: Readonly<Record<string, string>> = {
  'town/essex-town': 'Essex',
  'town/underhill-town': 'Underhill',
};

/**
 * Incorporated villages and village school districts that AOE weights as
 * towns. The workbook has towns only, so each carries the whole figures of the
 * town it lies in (a district holding two of them counts the town once).
 */
export const SPARSITY_VILLAGES: Readonly<Record<string, string>> = {
  'town/barton-id': 'Barton',
  'town/orleans-id': 'Barton',
  'town/bradford-id': 'Bradford',
  'town/bennington-id': 'Bennington',
  'town/north-bennington': 'Bennington',
  'town/wells-river': 'Newbury',
};

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z]/g, '');

/**
 * The workbook municipality a registry town entity takes its figures from, or
 * null. Order: villages, aliases, then `st-`/`mt-` spelled out as Saint/Mount,
 * then the slug's own name (letters compared, case and punctuation ignored).
 */
export function municipalityFor(entity: string, names: ReadonlySet<string>): string | null {
  const direct = SPARSITY_VILLAGES[entity] ?? SPARSITY_TOWN_ALIASES[entity];
  if (direct !== undefined) return names.has(direct) ? direct : null;
  const slug = entity
    .replace(/^town\//, '')
    .replace(/^st-/, 'saint-')
    .replace(/^mt-/, 'mount-');
  const want = norm(slug);
  for (const n of names) if (norm(n) === want) return n;
  return null;
}
