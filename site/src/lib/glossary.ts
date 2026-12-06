/**
 * Links from a page to one definition in the glossary explanation
 * (src/content/explanations/vt-4-glossary.md). Only terms listed here can be
 * linked, and glossary.test.ts checks each still exists in the glossary, so a
 * renamed entry fails the tests instead of leaving a dead anchor.
 */
import { glossaryId } from './glossary-id.mjs';

export const GLOSSARY_PATH = '/explanations/vt-4-glossary/';

/** The glossary's opening text for each term the site links to. */
export const GLOSSARY_TERMS = {
  adm: 'ADM (average daily membership)',
  cla: 'CLA (Common Level of Appraisal)',
  homestead: 'Homestead',
  marginOfError: 'Margin of error',
  supervisoryUnion: 'Supervisory union',
  grouping: 'Grouping',
  act170: 'Act 170, 2026',
  act73: 'Act 73, 2025',
  educationFund: 'Education Fund',
  educationSpending: 'Education spending',
  equalizedTaxRate: 'Equalized tax rate',
  excessSpending: 'Excess spending threshold',
  foundationFormula: 'Foundation formula',
  giniIndex: 'Gini index',
  grandList: 'Grand list',
  nonHomestead: 'Non-homestead',
  perPupilSpending: 'Per pupil spending',
  reappraisal: 'Reappraisal',
  seasonalHome: 'Seasonal home',
  weightedCount: 'Weighted student count',
  yield: 'Yield',
} as const;

export type GlossaryTerm = keyof typeof GLOSSARY_TERMS;

/** The address of a term's definition, without the site's base prefix: "/explanations/vt-4-glossary/#cla". */
export function glossaryHref(term: GlossaryTerm): string {
  return `${GLOSSARY_PATH}#${glossaryId(GLOSSARY_TERMS[term])}`;
}
