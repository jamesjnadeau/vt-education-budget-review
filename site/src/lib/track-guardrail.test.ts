import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// --- Scanner helpers (pinned by the sample tests below) ---------------------------------

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Any use of the `posthog` global: `posthog.capture`, `posthog?.capture`, `posthog['capture']`,
 * `window['posthog']`, and an alias such as `const ph = window.posthog`. Only `lib/track.ts`,
 * `env.d.ts` and the inline snippet may name it. A dotted name inside a string (`us.posthog.com`)
 * and `posthogConfig` are not uses.
 */
const POSTHOG_USE =
  /(?<![\w$\/'"-])(?<![\w$]\.)posthog(?![\w$-])|(?<=\b(?:window|globalThis|self|top|parent)\s*\??\.\s*)posthog(?![\w$-])|\[\s*['"`]posthog['"`]\s*\]/g;
const TYPED_VALUE =
  /\.value\b|\bvalueOf\s*\(|\.textContent\b|\.innerText\b|\.valueAs\w+|\.innerHTML\b|\.outerHTML\b|\.selectedOptions\b|\bFormData\b|\blocation\b|\.search\b|\.searchParams\b|\.href\b|\.hash\b/;

/** The text with comments blanked, keeping line breaks (a `//` inside a string such as `https://` is not a comment). */
export function stripComments(text: string): string {
  const blank = (s: string) => s.replace(/[^\n]/g, ' ');
  return text
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/<!--[\s\S]*?-->/g, blank)
    .replace(/(^|\s)\/\/[^\n]*/g, (m, lead: string) => lead + blank(m.slice(lead.length)));
}

/** Lines (1-based) that use the `posthog` global in any form (comments are ignored). */
export function findPosthogUses(text: string): number[] {
  const code = stripComments(text);
  const lines: number[] = [];
  for (const m of code.matchAll(POSTHOG_USE)) {
    lines.push(code.slice(0, m.index).split('\n').length);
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
  .filter((f) => f.rel !== 'lib/track.ts' && f.rel !== 'env.d.ts')
  .map((f) => {
    const raw = readFileSync(f.path, 'utf8');
    return { rel: f.rel, text: f.rel === 'components/posthog.astro' ? stripInlineSnippet(raw) : raw };
  });

// --- The scanner itself ----------------------------------------------------------------

describe('guardrail scanner', () => {
  it('flags direct posthog.capture and posthog?.capture', () => {
    expect(findPosthogUses('window.posthog?.capture(e, p);')).toEqual([1]);
    expect(findPosthogUses('a\nwindow.posthog.capture(e);')).toEqual([2]);
    expect(findPosthogUses('(window as W).posthog?.capture(e)')).toEqual([1]);
    expect(findPosthogUses('posthog ?. capture(e)')).toEqual([1]);
  });

  it("flags bracket access, aliases of window.posthog and window['posthog']", () => {
    expect(findPosthogUses("posthog['capture'](e)")).toEqual([1]);
    expect(findPosthogUses("posthog?.['capture'](e)")).toEqual([1]);
    expect(findPosthogUses("const ph = window.posthog;\nph.capture('x');")).toEqual([1]);
    expect(findPosthogUses("window['posthog'].capture('x')")).toEqual([1]);
    expect(findPosthogUses("globalThis.posthog?.capture('x')")).toEqual([1]);
    expect(findPosthogUses('const { capture } = posthog;')).toEqual([1]);
  });

  it('does not flag track(), unrelated names, strings that hold a posthog domain or comments', () => {
    expect(findPosthogUses("track('wizard_completed', {});")).toEqual([]);
    expect(findPosthogUses('const posthogConfig = {};')).toEqual([]);
    expect(findPosthogUses('screenCapture(x)')).toEqual([]);
    expect(findPosthogUses("const U = 'https://us.posthog.com';")).toEqual([]);
    expect(findPosthogUses("import P from '../components/posthog.astro';")).toEqual([]);
    expect(findPosthogUses('// posthog.capture is not used here\nconst a = 1;')).toEqual([]);
    expect(findPosthogUses('/**\n * posthog is absent in dev\n */\nconst a = 1;')).toEqual([]);
  });

  it('flags .value, valueOf(, .textContent and .innerText inside track( arguments', () => {
    expect(findTypedValueInTrack("track('wizard_field_changed', { field: input.value });")).toHaveLength(1);
    expect(findTypedValueInTrack("track('x', { n: Number(a).valueOf() });")).toHaveLength(1);
    expect(findTypedValueInTrack("track('x', { t: el.textContent });")).toHaveLength(1);
    expect(findTypedValueInTrack("track('x', { t: el.innerText }, { page });")).toHaveLength(1);
    expect(findTypedValueInTrack("track('x', {\n  a: 1,\n  b: f(g(box.value)),\n});")).toHaveLength(1);
  });

  it('flags .valueAsNumber, html, selected options, form data and URL reads inside track( arguments', () => {
    expect(findTypedValueInTrack("track('x', { n: box.valueAsNumber });")).toHaveLength(1);
    expect(findTypedValueInTrack("track('x', { n: box.valueAsDate });")).toHaveLength(1);
    expect(findTypedValueInTrack("track('x', { h: el.innerHTML });")).toHaveLength(1);
    expect(findTypedValueInTrack("track('x', { s: sel.selectedOptions.length });")).toHaveLength(1);
    expect(findTypedValueInTrack("track('x', { s: [...new FormData(form).keys()].length });")).toHaveLength(1);
    expect(findTypedValueInTrack("track('x', { n: decodeEstimated(window.location.search).size });")).toHaveLength(1);
    expect(findTypedValueInTrack("track('x', { n: location.search.length });")).toHaveLength(1);
    expect(findTypedValueInTrack("track('x', { n: new URL(a.href).search.length });")).toHaveLength(1);
    expect(findTypedValueInTrack("track('x', { n: params.searchParams.size });")).toHaveLength(1);
    expect(findTypedValueInTrack("track('x', { n: window.location.hash.length });")).toHaveLength(1);
  });

  it('does not flag clean track() calls or typed values outside them', () => {
    expect(findTypedValueInTrack("track('wizard_field_changed', { field: id, step, source: 'typed' });")).toEqual([]);
    expect(findTypedValueInTrack("const v = input.value;\ntrack('x', { field: id });")).toEqual([]);
    expect(findTypedValueInTrack("track('x', { field: id }); const v = input.value;")).toEqual([]);
    expect(findTypedValueInTrack("track('x', { note: ')' }); el.textContent = 'a';")).toEqual([]);
    expect(findTypedValueInTrack('retrack(a.value); this.track(b.value);')).toEqual([]);
    expect(findTypedValueInTrack("const n = decodeEstimated(window.location.search).size;\ntrack('x', { n });")).toEqual([]);
  });

  it('reads parens inside strings correctly', () => {
    expect(findTypedValueInTrack("track('x', { a: ')', b: el.value });")).toHaveLength(1);
  });

  it('exempts only the inline snippet of posthog.astro', () => {
    const astro = "<script is:inline>window.posthog.capture('x')</script>\n<script>window.posthog.capture('y')</script>";
    expect(findPosthogUses(stripInlineSnippet(astro))).toEqual([2]);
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

  it('has no use of the posthog global outside lib/track.ts, env.d.ts and the inline snippet', () => {
    const hits = scanned.flatMap((f) => findPosthogUses(f.text).map((line) => `${f.rel}:${line}`));
    expect(hits).toEqual([]);
  });

  it('has no typed value read inside any track( call', () => {
    const hits = scanned.flatMap((f) => findTypedValueInTrack(f.text).map((call) => `${f.rel}: ${call.trim()}`));
    expect(hits).toEqual([]);
  });
});
