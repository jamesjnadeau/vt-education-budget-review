import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * The combiner's public words (AGENT.md: about a 5th-grade reading level; README rule 3: no
 * "saving", ranking, scoring or "best" about groups). Only the "What this tool will not do" fold
 * may name those words, to say the tool does not do them.
 */

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path: string) => readFileSync(join(SRC, path), 'utf8');

/** The page's text with comments, scripts and the "will not do" fold taken out. */
function pageText(): string {
  const src = read('components/CombinerWizardPage.astro')
    .replace(/^---[\s\S]*?\n---/, '')
    .replace(/<script[\s\S]*?<\/script>/g, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
  const notDo = src.indexOf('<h2>What this tool will not do</h2>');
  expect(notDo, 'the "will not do" heading').toBeGreaterThan(0);
  return src.slice(0, notDo).replace(/\s+/g, ' ');
}

const RANK_WORDS = /saving|\bbest\b|\brank|\bscor(e|ing)\b/i;

describe('the combiner page words', () => {
  it('names no saving, ranking, scoring or "best" outside the fold that says the tool does none of them', () => {
    expect(pageText()).not.toMatch(RANK_WORDS);
    for (const file of ['combiner-steps.ts', 'combiner-groups.ts', 'combiner-strips.ts', 'combiner-foundation.ts', 'combiner-result.ts']) {
      expect(read(`scripts/${file}`), file).not.toMatch(RANK_WORDS);
    }
  });

  it('says why only FY2026 runs in plain words, with no word about the site\'s build', () => {
    const start = pageText();
    expect(start).toContain(
      "Only FY2026 can be run for now. This page has each town's common level of appraisal (how close the town's listed property values are to what homes really sell for) only for that year.",
    );
    expect(start).not.toMatch(/this build/);
  });
});
