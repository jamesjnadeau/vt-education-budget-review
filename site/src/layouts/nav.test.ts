import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const BASE = fileURLToPath(new URL('./Base.astro', import.meta.url));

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
