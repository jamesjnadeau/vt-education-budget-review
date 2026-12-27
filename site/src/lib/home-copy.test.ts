import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const home = readFileSync(new URL('../pages/index.astro', import.meta.url), 'utf8');

describe('home page hero', () => {
  it('does not tell visitors they need to know nothing', () => {
    expect(home).not.toMatch(/do not need to know\s+anything first/);
  });

  it('still points to the explanations, one step at a time', () => {
    expect(home).toMatch(/These short pieces\s+explain it one step at a time\./);
  });
});
