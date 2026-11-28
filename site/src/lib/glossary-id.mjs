/**
 * The anchor id of a glossary entry, from the bold term that opens it.
 *
 * "CLA (Common Level of Appraisal)." -> "cla"; "Agency of Education (AOE)." ->
 * "agency-of-education"; "Non-homestead." -> "non-homestead". Everything from
 * the first "(" on is dropped, so the id is the term as people say it.
 *
 * Plain .mjs so both the markdown plugin (loaded by astro.config.mjs) and the
 * typed lookup can use the one rule.
 */
export function glossaryId(term) {
  return term
    .split('(')[0]
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
