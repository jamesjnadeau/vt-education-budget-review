import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// --- Scanner helpers (pinned by the sample tests below) ---------------------------------

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');

const DIRECT_CAPTURE = /\bposthog\s*(?:\?\.|\.)\s*capture\b/g;
const TYPED_VALUE = /\.value\b|\bvalueOf\s*\(|\.textContent\b|\.innerText\b/;

/** Lines (1-based) holding a direct `posthog.capture` / `posthog?.capture`. */
export function findDirectCaptures(text: string): number[] {
  const lines: number[] = [];
  for (const m of text.matchAll(DIRECT_CAPTURE)) {
    lines.push(text.slice(0, m.index).split('\n').length);
  }
  return lines;
}

/** The argument text of every `track(` call, up to its matching close paren. */
export function trackCallArguments(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/(?<![\w$.])track\s*\(/g)) {
    const start = m.index! + m[0].length;
    let depth = 1;
    let i = start;
    let quote: string | null = null;
    for (; i < text.length && depth > 0; i++) {
      const c = text[i]!;
      if (quote) {
        if (c === '\\') i++;
        else if (c === quote) quote = null;
      } else if (c === "'" || c === '"' || c === '`') quote = c;
      else if (c === '(') depth++;
      else if (c === ')') depth--;
    }
    out.push(text.slice(start, i - 1));
  }
  return out;
}

/** The track( calls whose arguments read a typed value. */
export function findTypedValueInTrack(text: string): string[] {
  return trackCallArguments(text).filter((args) => TYPED_VALUE.test(args));
}

/** The inline snippet in posthog.astro (the vendor loader and init), which is exempt. */
export function stripInlineSnippet(text: string): string {
  return text.replace(/<script\b[^>]*\bis:inline\b[^>]*>[\s\S]*?<\/script>/g, '');
}

function sourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...sourceFiles(path));
    else if (/\.(ts|astro)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) files.push(path);
  }
  return files;
}

const scanned = sourceFiles(SRC)
  .map((path) => ({ rel: relative(SRC, path).split(sep).join('/'), path }))
  .filter((f) => f.rel !== 'lib/track.ts')
  .map((f) => {
    const raw = readFileSync(f.path, 'utf8');
    return { rel: f.rel, text: f.rel === 'components/posthog.astro' ? stripInlineSnippet(raw) : raw };
  });

// --- The scanner itself ----------------------------------------------------------------

describe('guardrail scanner', () => {
  it('flags direct posthog.capture and posthog?.capture', () => {
    expect(findDirectCaptures('window.posthog?.capture(e, p);')).toEqual([1]);
    expect(findDirectCaptures('a\nwindow.posthog.capture(e);')).toEqual([2]);
    expect(findDirectCaptures('(window as W).posthog?.capture(e)')).toEqual([1]);
    expect(findDirectCaptures('posthog ?. capture(e)')).toEqual([1]);
  });

  it('does not flag track() or unrelated names', () => {
    expect(findDirectCaptures("track('wizard_completed', {});")).toEqual([]);
    expect(findDirectCaptures('const posthogConfig = {};')).toEqual([]);
    expect(findDirectCaptures('screenCapture(x)')).toEqual([]);
  });

  it('flags .value, valueOf(, .textContent and .innerText inside track( arguments', () => {
    expect(findTypedValueInTrack("track('wizard_field_changed', { field: input.value });")).toHaveLength(1);
    expect(findTypedValueInTrack("track('x', { n: Number(a).valueOf() });")).toHaveLength(1);
    expect(findTypedValueInTrack("track('x', { t: el.textContent });")).toHaveLength(1);
    expect(findTypedValueInTrack("track('x', { t: el.innerText }, { page });")).toHaveLength(1);
    expect(findTypedValueInTrack("track('x', {\n  a: 1,\n  b: f(g(box.value)),\n});")).toHaveLength(1);
  });

  it('does not flag clean track() calls or typed values outside them', () => {
    expect(findTypedValueInTrack("track('wizard_field_changed', { field: id, step, source: 'typed' });")).toEqual([]);
    expect(findTypedValueInTrack("const v = input.value;\ntrack('x', { field: id });")).toEqual([]);
    expect(findTypedValueInTrack("track('x', { field: id }); const v = input.value;")).toEqual([]);
    expect(findTypedValueInTrack("track('x', { note: ')' }); el.textContent = 'a';")).toEqual([]);
    expect(findTypedValueInTrack('retrack(a.value); this.track(b.value);')).toEqual([]);
  });

  it('reads parens inside strings correctly', () => {
    expect(findTypedValueInTrack("track('x', { a: ')', b: el.value });")).toHaveLength(1);
  });

  it('exempts only the inline snippet of posthog.astro', () => {
    const astro = "<script is:inline>window.posthog.capture('x')</script>\n<script>window.posthog.capture('y')</script>";
    expect(findDirectCaptures(stripInlineSnippet(astro))).toEqual([2]);
  });
});

// --- The repository --------------------------------------------------------------------

describe('analytics guardrail over site/src', () => {
  it('scans a real set of files', () => {
    const rels = scanned.map((f) => f.rel);
    expect(scanned.length).toBeGreaterThan(50);
    expect(rels).toContain('scripts/model-tool.ts');
    expect(rels).toContain('components/posthog.astro');
    expect(rels).not.toContain('lib/track.ts');
    expect(rels.some((r) => r.endsWith('.test.ts'))).toBe(false);
  });

  it('has no direct posthog.capture outside lib/track.ts and the inline snippet', () => {
    const hits = scanned.flatMap((f) => findDirectCaptures(f.text).map((line) => `${f.rel}:${line}`));
    expect(hits).toEqual([]);
  });

  it('has no typed value read inside any track( call', () => {
    const hits = scanned.flatMap((f) => findTypedValueInTrack(f.text).map((call) => `${f.rel}: ${call.trim()}`));
    expect(hits).toEqual([]);
  });
});
