/**
 * The Merger Comparisons page (/model/merger-comparisons/): DOM glue only. It reads the boxes, asks
 * `compareMergers` for the rows, and draws what merger-comparison-view.ts returns. Every decision is in
 * merger-comparison.ts, merger-comparison-form.ts and merger-comparison-view.ts.
 *
 * It never rewrites a box while the reader types in it: a link sets the boxes once, at load.
 */
import type { DeflatorRecord } from '@vt-budget/model';

import { track } from '../lib/track.ts';
import type { PrefillSpending } from './adm-prefill.ts';
import type { CombinerData } from './combiner-view.ts';
import { decodeLink, drawableBoxes, encodeLink, startForm, type MergerBoxId, type MergerForm } from './merger-comparison-form.ts';
import { compareMergers, mergerSources } from './merger-comparison.ts';
import { filledInMarkup, mergerListMarkup, messageMarkup, tablesParts } from './merger-comparison-view.ts';
import type { RawParameterSet } from './foundation-params.ts';

const PAGE = 'merger_comparisons';
const YEARS = [2030, 2031, 2032, 2033, 2034] as const;

const byId = <T extends HTMLElement>(id: string): T | null => document.getElementById(id) as T | null;
const esc = (text: string): string => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

const BOX_IDS: readonly MergerBoxId[] = ['merger-su-factor', 'merger-group-factor', 'merger-rate', 'merger-yield'];

export function initMergerComparison(
  raw: readonly RawParameterSet[],
  data: CombinerData,
  spending: Readonly<Record<string, Readonly<Record<string, PrefillSpending>>>>,
  series: DeflatorRecord | null,
): void {
  const message = byId<HTMLElement>('merger-message');
  const sources = mergerSources(raw, data, spending, series);
  if (sources === null) {
    if (message) message.textContent = `This page has no numbers for FY${data.fiscal_year}, so it cannot work anything out.`;
    return;
  }
  const start = startForm(sources);
  const group = byId<HTMLSelectElement>('merger-group');
  const year = byId<HTMLSelectElement>('merger-year');
  const box = (id: MergerBoxId): HTMLInputElement | null => byId<HTMLInputElement>(id);
  const list = byId<HTMLElement>('merger-list');
  const tables = byId<HTMLElement>('merger-tables');
  const today = byId<HTMLElement>('merger-table-today');
  const formula = byId<HTMLElement>('merger-table-new');
  const filled = byId<HTMLElement>('merger-filled-in');
  const toCombiner = byId<HTMLAnchorElement>('merger-combiner-link');
  const shareStatus = byId<HTMLElement>('merger-share-status');
  const base = toCombiner?.dataset.base ?? '';

  // What the link says, once, at load.
  const opened = decodeLink(location.search, start, data);
  let notes = opened.notes;
  const put = (form: MergerForm): void => {
    if (group) group.value = form.group === null ? '' : String(form.group);
    if (year) year.value = String(form.year);
    const values: Record<MergerBoxId, string> = {
      'merger-su-factor': form.suFactor,
      'merger-group-factor': form.groupFactor,
      'merger-rate': form.statewideRate,
      'merger-yield': form.supplementalYield,
    };
    for (const id of BOX_IDS) {
      const el = box(id);
      if (el) el.value = values[id];
    }
  };
  put(opened.form);
  if (opened.fields > 0) track('shared_link_opened', { field_count: opened.fields, estimate_count: 0 }, { page: PAGE });

  function readForm(): MergerForm {
    const picked = Number(group?.value ?? '');
    const y = Number(year?.value ?? '');
    return {
      group: group?.value ? picked : null,
      suFactor: box('merger-su-factor')?.value ?? '',
      groupFactor: box('merger-group-factor')?.value ?? '',
      year: YEARS.find((v) => v === y) ?? start.year,
      statewideRate: box('merger-rate')?.value ?? '',
      supplementalYield: box('merger-yield')?.value ?? '',
    };
  }

  const show = (el: HTMLElement | null, on: boolean): void => {
    if (el) el.hidden = !on;
  };
  const notesHtml = (): string => notes.map((n) => `<p class="merger-message">${esc(n)}</p>`).join('');

  /** Set markup only when it changed, so a live region is not read again for the same words. */
  const lastHtml = new Map<HTMLElement, string>();
  const setHtml = (el: HTMLElement | null, html: string): void => {
    if (!el || lastHtml.get(el) === html) return;
    lastHtml.set(el, html);
    el.innerHTML = html;
  };
  const printSummary = byId<HTMLElement>('merger-print-summary');
  const describedBy = new Map<string, string>();
  for (const id of BOX_IDS) describedBy.set(id, box(id)?.getAttribute('aria-describedby') ?? '');

  function render(): void {
    const form = readForm();
    const { boxes, problems } = drawableBoxes(form);
    for (const id of BOX_IDS) {
      const el = box(id);
      if (!el) continue;
      const bad = problems.some((p) => p.box === id);
      if (bad) el.setAttribute('aria-invalid', 'true');
      else el.removeAttribute('aria-invalid');
      el.setAttribute('aria-describedby', `${describedBy.get(id) ?? ''}${bad ? ` ${id}-problem` : ''}`.trim());
    }
    const problemsHtml =
      problems.length === 0
        ? ''
        : `<p class="merger-message">Fix ${boxes === null ? 'these boxes first' : 'these boxes to see the new formula'}:</p><ul>${problems.map((p) => `<li id="${p.box}-problem">${esc(p.text)}</li>`).join('')}</ul>`;
    const clear = (): void => {
      setHtml(list, '');
      setHtml(today, '');
      setHtml(formula, '');
      setHtml(filled, '');
      if (printSummary) printSummary.textContent = '';
      show(tables, false);
    };
    if (toCombiner) toCombiner.href = `${base}/combiner/`;

    if (boxes === null) {
      clear();
      setHtml(message, notesHtml() + problemsHtml);
      return;
    }
    if (form.group === null) {
      clear();
      setHtml(message, notesHtml() + problemsHtml + messageMarkup({ kind: 'unknown_group' }, data));
      return;
    }
    const c = compareMergers(form.group, boxes, sources!);
    if (c.kind !== 'ready') {
      clear();
      setHtml(message, notesHtml() + messageMarkup(c, data));
      return;
    }
    setHtml(message, notesHtml() + problemsHtml);
    setHtml(list, mergerListMarkup(c, data));
    const parts = tablesParts(c, form.year, data);
    setHtml(today, parts.today);
    setHtml(formula, parts.newFormula);
    setHtml(filled, filledInMarkup(c, sources!));
    show(tables, true);
    if (printSummary) {
      printSummary.textContent = `${c.name}. Spending multiplier for each supervisory union: ${form.suFactor}. For the whole group: ${form.groupFactor}. State tax rate: ${form.statewideRate || 'blank'}. Yield: ${form.supplementalYield || 'blank'}. New formula year: ${form.year}.`;
    }
    if (toCombiner) toCombiner.href = `${base}/combiner/?y=${data.fiscal_year}&d=${c.group.districts.join(',')}`;
  }

  const form = byId<HTMLFormElement>('merger-form');
  form?.addEventListener('submit', (e) => e.preventDefault());
  const redraw = (): void => {
    // A reader who has changed something has seen the link's notes.
    render();
  };
  form?.addEventListener('input', redraw);
  form?.addEventListener('change', () => {
    notes = [];
    redraw();
  });

  byId<HTMLButtonElement>('merger-share')?.addEventListener('click', () => {
    const url = encodeLink(`${location.origin}${location.pathname}`, readForm(), start);
    const clipboard = navigator.clipboard;
    const say = (text: string): void => {
      if (shareStatus) shareStatus.textContent = text;
    };
    if (clipboard) {
      clipboard.writeText(url).then(
        () => {
          say('Link copied.');
          track('scenario_link_shared', { delivery: 'clipboard' }, { page: PAGE });
        },
        () => {
          say(url);
          track('scenario_link_shared', { delivery: 'manual' }, { page: PAGE });
        },
      );
    } else {
      say(url);
      track('scenario_link_shared', { delivery: 'manual' }, { page: PAGE });
    }
  });
  byId<HTMLButtonElement>('merger-print')?.addEventListener('click', () => {
    track('results_exported', { format: 'print' }, { page: PAGE });
    window.print();
  });

  // Folded text prints closed, so open every fold for print and put each one back after.
  let before: Array<[HTMLDetailsElement, boolean]> = [];
  window.addEventListener('beforeprint', () => {
    before = [...document.querySelectorAll<HTMLDetailsElement>('main details')].map((d) => [d, d.open]);
    for (const [d] of before) d.open = true;
  });
  window.addEventListener('afterprint', () => {
    for (const [d, wasOpen] of before) d.open = wasOpen;
    before = [];
  });

  render();
}

