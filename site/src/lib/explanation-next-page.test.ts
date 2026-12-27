import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const page = readFileSync(new URL('../pages/explanations/[slug].astro', import.meta.url), 'utf8');

describe('explanation page foot', () => {
  it('shows an Up next card from nextExplanation', () => {
    expect(page).toContain("import ExplanationNext from '../../components/ExplanationNext.astro'");
    expect(page).toContain('nextExplanation(');
    expect(page).toContain('<ExplanationNext');
  });

  it('points the last explanation to Find your town', () => {
    expect(page).toContain('Find your town');
    expect(page).toContain('`${base}/my/`');
  });
});
