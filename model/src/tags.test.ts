import { describe, expect, it } from 'vitest';

import { STEP_KEYS, createContext, input, sum, tag, tagOf } from './index.ts';
import type { NodeTag } from './index.ts';
import { syntheticParameters } from './testing/synthetic.ts';

function newCtx() {
  return createContext(syntheticParameters());
}

function twoInputSum(ctx: ReturnType<typeof newCtx>) {
  const a = input(ctx, 'Seats', 3, 'count');
  const b = input(ctx, 'Chairs', 4, 'count');
  return sum(ctx, 'Total', [a, b], 'count');
}

describe('node tags', () => {
  it('tag returns the identical node object', () => {
    const ctx = newCtx();
    const node = twoInputSum(ctx);
    expect(tag(ctx, node, { step: 'students', key: 'total' })).toBe(node);
  });

  it('tagOf reads back what tag recorded', () => {
    const ctx = newCtx();
    const node = twoInputSum(ctx);
    const t: NodeTag = { step: 'extra_weight', key: 'total', slot: 'density', hint: 'rounded' };
    tag(ctx, node, t);
    expect(tagOf(ctx, node)).toEqual(t);
  });

  it('tagOf gives undefined for an untagged node', () => {
    const ctx = newCtx();
    const node = twoInputSum(ctx);
    expect(tagOf(ctx, node)).toBeUndefined();
    // Tagging a different node does not tag this one.
    tag(ctx, twoInputSum(ctx), { step: 'result', key: 'other' });
    expect(tagOf(ctx, node)).toBeUndefined();
  });

  it('does not change the node value, id or explanation', () => {
    const ctx = newCtx();
    const node = twoInputSum(ctx);
    const before = { id: node.id, value: node.value, explanation: node.explanation, label: node.label };
    tag(ctx, node, { step: 'students', key: 'total' });
    expect(before.value).toBe(7);
    expect({ id: node.id, value: node.value, explanation: node.explanation, label: node.label }).toEqual(before);
  });

  it('keeps tags separate between contexts', () => {
    const ctxA = newCtx();
    const ctxB = newCtx();
    const nodeA = twoInputSum(ctxA);
    const nodeB = twoInputSum(ctxB);
    // Ids restart per context, so the two nodes share an id.
    expect(nodeA.id).toBe(nodeB.id);
    tag(ctxA, nodeA, { step: 'students', key: 'total' });
    expect(tagOf(ctxB, nodeB)).toBeUndefined();
    expect(ctxB.tags.size).toBe(0);
    expect(ctxA.tags.size).toBe(1);
  });

  it('starts every context with an empty tag table', () => {
    expect(newCtx().tags.size).toBe(0);
  });

  it('tagging the same node twice with the same tag is a no-op', () => {
    const ctx = newCtx();
    const node = twoInputSum(ctx);
    tag(ctx, node, { step: 'students', key: 'total', slot: 'density' });
    expect(() => tag(ctx, node, { step: 'students', key: 'total', slot: 'density' })).not.toThrow();
    expect(ctx.tags.size).toBe(1);
  });

  it('tagging the same node twice with a different step throws, naming the node id', () => {
    const ctx = newCtx();
    const node = twoInputSum(ctx);
    tag(ctx, node, { step: 'students', key: 'total' });
    expect(() => tag(ctx, node, { step: 'result', key: 'total' })).toThrow(Error);
    expect(() => tag(ctx, node, { step: 'result', key: 'total' })).toThrow(node.id);
    // The first tag survives the failed retag.
    expect(tagOf(ctx, node)).toEqual({ step: 'students', key: 'total' });
  });

  it('tagging the same node twice with a different key, slot or hint also throws', () => {
    const ctx = newCtx();
    const node = twoInputSum(ctx);
    tag(ctx, node, { step: 'students', key: 'total', slot: 'density', hint: 'rounded' });
    expect(() => tag(ctx, node, { step: 'students', key: 'other', slot: 'density', hint: 'rounded' })).toThrow(node.id);
    expect(() => tag(ctx, node, { step: 'students', key: 'total', slot: 'cla', hint: 'rounded' })).toThrow(node.id);
    expect(() => tag(ctx, node, { step: 'students', key: 'total', slot: 'density', hint: 'rule_check' })).toThrow(node.id);
    expect(() => tag(ctx, node, { step: 'students', key: 'total' })).toThrow(node.id);
  });

  it('lists the step keys in wizard order', () => {
    expect(STEP_KEYS).toEqual([
      'students',
      'extra_weight',
      'sparse_small',
      'spending_town',
      'state_figure',
      'result',
      'compare',
    ]);
  });
});
