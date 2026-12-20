/**
 * Source-text pins for the report and CSV buttons' wiring (the DOM glue the
 * node tests cannot run; the browser walk checks it for real). Bodies are cut
 * out by brace matching, so a call that moves out of its handler fails here.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (path: string): string => readFileSync(join(SRC, path), 'utf8');

/** The text between the first `{` after `marker` and its matching `}`. */
function bodyOf(src: string, marker: string): string {
  const at = src.indexOf(marker);
  if (at < 0) throw new Error(`no ${marker}`);
  const open = src.indexOf('{', at + marker.length - 1);
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') {
      depth -= 1;
      if (depth === 0) return src.slice(open + 1, i);
    }
  }
  throw new Error(`unbalanced ${marker}`);
}

/** The element whose opening tag holds `marker`, up to its matching close tag (div or section). */
function elementOf(src: string, marker: string, tag: 'div' | 'section'): string {
  const at = src.indexOf(marker);
  const start = src.lastIndexOf(`<${tag}`, at);
  let depth = 0;
  const re = new RegExp(`<${tag}[\\s>]|</${tag}>`, 'g');
  re.lastIndex = start;
  for (let m = re.exec(src); m !== null; m = re.exec(src)) {
    depth += m[0].startsWith('</') ? -1 : 1;
    if (depth === 0) return src.slice(start, m.index + m[0].length);
  }
  throw new Error(`unbalanced ${marker}`);
}

const combinerPage = read('components/CombinerWizardPage.astro');
const combinerTool = read('scripts/combiner-tool.ts');
const modelPage = read('components/ModelWizardPage.astro');
const foundationPage = read('pages/model/foundation/index.astro');
const foundationActions = read('scripts/report/foundation-actions.ts');
const combinerActions = read('scripts/report/combiner-actions.ts');
const actions = read('components/ResultsActions.astro');

describe('the report and CSV buttons', () => {
  it('ResultsActions draws the two buttons, the help line and a status line, by prefix', () => {
    expect(actions).toContain('id={`${idPrefix}-report-open`}');
    expect(actions).toContain('id={`${idPrefix}-csv`}');
    expect(actions).toContain('id={`${idPrefix}-actions-status`}');
    expect(actions).toContain('role="status"');
    expect(actions).toContain("import '../styles/results-actions.css';");
    expect(actions).toContain('data-results-actions');
  });

  it('puts the combiner buttons in the Result step, beside the copy link button', () => {
    const result = elementOf(combinerPage, 'data-step="result"', 'section');
    const tools = elementOf(result, 'class="share-tools"', 'div');
    expect(tools).toContain('<ResultsActions idPrefix="combiner" />');
    expect(tools).toContain('id="combiner-share"');
    expect(tools.indexOf('<ResultsActions')).toBeLessThan(tools.indexOf('id="combiner-share"'));
    expect(combinerPage.match(/<ResultsActions/g)).toHaveLength(1);
  });

  it('the combiner link carries the ticked towns, and a link sets them', () => {
    const share = bodyOf(combinerTool, "shareButton?.addEventListener('click', () =>");
    expect(share).toContain('linkTowns(ticks, towns)');
    const setRan = bodyOf(combinerTool, 'function setRan(');
    expect(setRan).toContain('linkTicks(');
    expect(setRan).toContain('carryTicks(');
  });

  it('the combiner buttons read the page at click time and track the page name only', () => {
    // combiner-tool.ts keeps its two track() calls (event-page.test.ts): the buttons live in combiner-actions.ts.
    expect(combinerTool).not.toContain("'results_exported'");
    const reader = bodyOf(combinerTool, 'attachCombinerActions(root, () =>');
    expect(reader).toContain("source.kind !== 'ran'");
    expect(reader).toContain('linkTowns(ticks, towns)');
    expect(reader).toContain('result: source.result');
    expect(combinerActions.match(/track\(/g)).toHaveLength(1);
    const csv = bodyOf(combinerActions, "csvButton?.addEventListener('click', () =>");
    expect(csv).toContain("track('results_exported', { format: 'csv' }, { page: 'combiner' })");
    expect(csv).toContain('downloadCsv(');
    expect(csv).toContain('ACTION_WORDS.noResult');
    const report = bodyOf(combinerActions, "reportButton?.addEventListener('click', () =>");
    expect(report).toContain('combinerReportUrl(');
    expect(report).toContain('openReport(');
    expect(report).toContain('ACTION_WORDS.noResult');
    expect(report).not.toContain('track(');
  });

  it('gives /model/foundation/ its buttons through a slot /model/ leaves empty', () => {
    expect(modelPage.match(/<slot name="results-actions"/g)).toHaveLength(1);
    const compare = elementOf(modelPage, 'data-step="compare"', 'section');
    expect(compare).toContain("Astro.slots.has('results-actions') && <slot name=\"results-actions\" />");
    expect(modelPage).not.toContain('ResultsActions');
    expect(modelPage).not.toContain('results-actions.css');
    expect(foundationPage).toContain('<ResultsActions slot="results-actions" idPrefix="foundation" />');
    expect(modelPage).toContain("if (root?.dataset.page === 'foundation_best_guess') void import('../scripts/report/foundation-actions.ts')");
  });

  it('the foundation buttons read the page through exportState and track the page name', () => {
    expect(foundationActions).toContain('tool.exportState()');
    expect(foundationActions).toContain("track('results_exported', { format: 'csv' }, { page: 'foundation_best_guess' })");
    expect(foundationActions.match(/track\(/g)).toHaveLength(1);
    expect(foundationActions).toContain('foundationReportUrl(');
  });
});
