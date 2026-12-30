import { describe, expect, it } from 'vitest';

import { FOUNDATION_YEARS, tagOf, walk } from '@vt-budget/model';
import type { CalcNode, EngineContext } from '@vt-budget/model';

import type { ModelComputed } from '../model-compute.ts';
import { treeMatrix, type MatrixScenario } from '../wizard/tree-matrix.ts';
import { isWorkedOut, lawNode, nodeIndex } from './nodes.ts';
import { starts } from './starts.test-support.ts';

/** Every node reached from the page's roots and each year's compare roots. */
function reachable(computed: ModelComputed): CalcNode[] {
  const { roots, compare } = computed.result;
  const all = [...roots, ...(compare === null ? [] : FOUNDATION_YEARS.flatMap((y) => compare.rootsFor(y)))];
  const seen = new Map<string, CalcNode>();
  for (const r of all) walk(r, (n) => seen.set(n.id, n));
  return [...seen.values()];
}

/** The index a scenario of the tree matrix gives, as if it were a page run. */
function asComputed(s: MatrixScenario): ModelComputed {
  return { result: { ctx: s.ctx, roots: s.roots, compare: s.compare } } as unknown as ModelComputed;
}

/**
 * Every tagged node reached has a name: it is in the index, or the index holds a node with the same tag key
 * and the same value (two nodes may share a name only when they agree).
 */
function problems(label: string, computed: ModelComputed): string[] {
  const ctx: EngineContext = computed.result.ctx;
  const index = nodeIndex(computed);
  const named = new Set(index.values());
  const out: string[] = [];
  for (const n of reachable(computed)) {
    const tag = tagOf(ctx, n);
    if (tag === undefined || named.has(n)) continue;
    const twin = [...index.values()].find((m) => tagOf(ctx, m)?.key === tag.key && m.value === n.value);
    if (twin === undefined) out.push(`${label}: ${tag.key} (${n.label}) has no name, or shares one with a different value`);
  }
  return out;
}

describe('nodeIndex', () => {
  it('names every tagged node of every tree-matrix scenario with a compare tree', () => {
    const withCompare = treeMatrix().filter((s) => s.compare !== null);
    expect(withCompare.length).toBeGreaterThan(0);
    expect(withCompare.flatMap((s) => problems(s.name, asComputed(s)))).toEqual([]);
  });

  it('names every tagged node of every start', () => {
    const all = starts();
    expect(all.flatMap((s) => problems(s.name, s.input.computed))).toEqual([]);
  });

  it('names compare nodes per year, and small schools by row', () => {
    const matrix = treeMatrix();
    const card = nodeIndex(asComputed(matrix.find((x) => x.name === 'foundation card, filled')!));
    expect([...card.keys()].some((n) => /^compare\..+@2031$/.test(n))).toBe(true);
    expect(card.has('spend.per_pupil')).toBe(true);

    const school = [...nodeIndex(asComputed(matrix.find((x) => x.name === 'small school present')!)).keys()];
    expect(school).toContain('sparse.small_school.weight#1');
    expect(school).toContain('sparse.small_school.enrollment#1');
  });

  it('the placeholder weight (density blank) keeps the plain key', () => {
    const s = treeMatrix().find((x) => x.name === 'small school, density blank')!;
    const names = [...nodeIndex(asComputed(s)).keys()].filter((n) => n.startsWith('sparse.small_school'));
    expect(names).toContain('sparse.small_school.weight');
    expect(names.some((n) => n.includes('#'))).toBe(false);
  });
});

describe('isWorkedOut and lawNode', () => {
  const s = treeMatrix().find((x) => x.name === 'worked example')!;
  const index = nodeIndex(asComputed(s));

  it('an input is not worked out; a quotient is', () => {
    expect(isWorkedOut(s.ctx, index.get('spend.per_pupil')!)).toBe(true);
    const typed = [...index.values()].find((n) => n.op === 'input')!;
    expect(isWorkedOut(s.ctx, typed)).toBe(false);
  });

  it('a node tagged with the rule_check hint is not worked out', () => {
    let found = 0;
    for (const sc of treeMatrix()) {
      for (const n of reachable(asComputed(sc))) {
        if (tagOf(sc.ctx, n)?.hint !== 'rule_check') continue;
        found++;
        expect(isWorkedOut(sc.ctx, n), `${sc.name}: ${n.label}`).toBe(false);
      }
    }
    expect(found).toBeGreaterThan(0);
  });

  it('the rule_check hint alone makes a product node not worked out (the real ones are parameter nodes)', () => {
    const product = index.get('spend.per_pupil')!;
    expect(product.op).not.toBe('input');
    expect(product.op).not.toBe('parameter');
    expect(isWorkedOut(s.ctx, product)).toBe(true);
    const synthetic: CalcNode = { ...product, id: 'synthetic-rule-check' };
    const base = tagOf(s.ctx, product)!;
    s.ctx.tags.set(synthetic.id, { ...base, hint: 'rule_check' });
    try {
      expect(isWorkedOut(s.ctx, synthetic)).toBe(false);
    } finally {
      s.ctx.tags.delete(synthetic.id);
    }
  });

  it('lawNode gives a parameter node, and null for a key the set lacks', () => {
    const key = [...s.parameters.parameters.keys()][0]!;
    expect(lawNode(s.parameters, key, 'none')?.op).toBe('parameter');
    expect(lawNode(s.parameters, 'no.such.key', 'none')).toBeNull();
  });
});

describe('starts', () => {
  const all = starts();

  it('has the 19 starts the plan lists', () => {
    expect(all.map((s) => s.name)).toEqual([
      'example',
      'FY2025',
      'FY2026',
      'FY2026 adjusted',
      'FY2027',
      'FY2028',
      'FY2027 projected 0.98',
      'FY2027 projected 0.97',
      'FY2027 projected 0.96',
      'FY2027 projected 0.95',
      'FY2027 projected 0.94',
      'FY2026 State town/milton',
      'FY2026 State town/brighton',
      'FY2026 State ud/kingdom-east-64',
      'FY2026 State adjusted town/milton',
      'FY2026 State adjusted town/brighton',
      'FY2026 State adjusted ud/kingdom-east-64',
    ]);
  });

  it('every start is finished for the Result step and the New formula step', () => {
    const unfinished: string[] = [];
    for (const s of all) {
      const c = s.input.computed;
      if (c.rate.billedRate.value === null) unfinished.push(`${s.name}: Result has no billed rate`);
      if (c.membership.total.value === null) unfinished.push(`${s.name}: Result has no weighted count`);
      if (c.result.compare === null) {
        unfinished.push(`${s.name}: no New formula`);
        continue;
      }
      for (const y of FOUNDATION_YEARS) {
        const blank = c.result.compare.rootsFor(y).filter((r) => r.value === null);
        if (blank.length > 0) unfinished.push(`${s.name}: New formula ${y} has no value for ${blank.map((r) => r.label).join(', ')}`);
      }
    }
    expect(unfinished).toEqual([]);
  });

  it('rerun applies a change and works the page out again', () => {
    const s = all.find((x) => x.name === 'FY2026')!;
    const before = s.input.computed.rate.billedRate.value;
    const after = s.rerun({ spending: '15000000' }).rate.billedRate.value;
    expect(after).not.toBe(before);
    expect(s.rerun({}).rate.billedRate.value).toBe(before);
  });
});
