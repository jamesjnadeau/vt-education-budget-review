import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { glossaryId } from './glossary-id.mjs';
import { glossaryHref, GLOSSARY_TERMS, type GlossaryTerm } from './glossary.ts';

const md = readFileSync(new URL('../content/explanations/vt-4-glossary.md', import.meta.url), 'utf8');
const openers = [...md.matchAll(/^\*\*([^*]+?)\.\*\*/gm)].map((m) => m[1]!);

describe('glossary links', () => {
  it('derives ids from the term as people say it', () => {
    expect(glossaryId('CLA (Common Level of Appraisal)')).toBe('cla');
    expect(glossaryId('Agency of Education (AOE)')).toBe('agency-of-education');
    expect(glossaryId('Non-homestead')).toBe('non-homestead');
  });

  it('gives every glossary entry its own id', () => {
    const ids = openers.map(glossaryId);
    expect(ids.length).toBeGreaterThan(20);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(Object.keys(GLOSSARY_TERMS) as GlossaryTerm[])('links %s to an entry that exists', (term) => {
    expect(openers).toContain(GLOSSARY_TERMS[term]);
    expect(glossaryHref(term)).toMatch(/^\/explanations\/vt-4-glossary\/#[a-z0-9-]+$/);
  });
});
