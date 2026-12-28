import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const BASE = fileURLToPath(new URL('./Base.astro', import.meta.url));

it('links to Timeline once between the Data menu and Explanations in the header', () => {
  const src = readFileSync(BASE, 'utf8');
  const header = src.slice(src.indexOf('<nav '), src.indexOf('</nav>'));
  expect([...header.matchAll(/href=\{`\$\{base\}\/timeline\/`\}/g)]).toHaveLength(1);
  expect(header).toMatch(/<summary>Data<\/summary>[\s\S]*?<\/details>\s*<a href=\{`\$\{base\}\/timeline\/`\}>Timeline<\/a>\s*<a href=\{`\$\{base\}\/explanations\/`\}>Explanations<\/a>/);
});

it('links to Timeline once before Explanations in the footer', () => {
  const src = readFileSync(BASE, 'utf8');
  const footer = src.slice(src.indexOf('<footer'), src.indexOf('</footer>'));
  expect([...footer.matchAll(/href=\{`\$\{base\}\/timeline\/`\}/g)]).toHaveLength(1);
  expect(footer).toMatch(/<li><a href=\{`\$\{base\}\/timeline\/`\}>Timeline<\/a><\/li>\s*<li><a href=\{`\$\{base\}\/explanations\/`\}>Explanations<\/a><\/li>/);
});

describe('the Modeling menu', () => {
  const src = readFileSync(BASE, 'utf8');
  const block = src.slice(src.indexOf('const modelingNav = ['), src.indexOf('const dataNav = ['));

  it('lists the FY2026 sparsity weights page right after Small & sparse schools (owner request, 2026-12-20)', () => {
    const small = block.indexOf("['/small-sparse/', 'Small & sparse schools']");
    const weights = block.indexOf("['/methodology/sparsity-weights/', 'Sparsity weights']");
    expect(small).toBeGreaterThan(-1);
    expect(weights).toBeGreaterThan(small);
    expect(block.slice(small, weights).match(/\['\//g)).toHaveLength(1);
  });
});
