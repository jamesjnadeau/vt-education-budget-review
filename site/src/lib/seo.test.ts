import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { robotsTxt } from './seo.ts';

describe('robotsTxt', () => {
  it('adds a Sitemap line after the rules when the site has a real address', () => {
    expect(robotsTxt('A\n', 'https://x.org')).toBe('A\n\nSitemap: https://x.org/sitemap-index.xml\n');
  });

  it('serves the rules unchanged, with no Sitemap line and nothing added, in previews', () => {
    expect(robotsTxt('A\n', null)).toBe('A\n');
  });

  it('keeps the crawler rules byte for byte what they were when they were a static file', () => {
    const rules = readFileSync(new URL('./robots-rules.txt', import.meta.url));
    expect(createHash('sha256').update(rules).digest('hex')).toBe(
      'f8979c9e62e1789bbc54186520bd909ee64b5544e2dddbacc8c007eef947edb0',
    );
  });
});
