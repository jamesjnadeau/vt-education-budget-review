/**
 * The printable report pages' glue, kept small: draw the report (or why the
 * link cannot run) into the page, and tell the caller once that a report was
 * drawn (the page sends `results_exported` with format `report`). The pages'
 * own scripts (pages/combiner/report/, pages/model/foundation/report/) rebuild
 * the what-if and call these.
 */
import { esc } from '../wizard/math-view.ts';
import { PRINT_WORDS, reportMarkup } from './report-markup.ts';
import { textLine, type ReportModel } from './report-model.ts';

export type ReportOutcome = { kind: 'ran'; model: ReportModel } | { kind: 'none'; message: string; back: string };

/** Draw the outcome; `send('report')` only for a report that was drawn, once. */
export function drawReport(root: { innerHTML: string }, outcome: ReportOutcome, send: (format: 'report') => void): void {
  if (outcome.kind === 'none') {
    root.innerHTML = `<p class="report-none">${esc(outcome.message)}</p><p><a href="${esc(outcome.back)}">${esc(PRINT_WORDS.back)}</a></p>`;
    return;
  }
  root.innerHTML = reportMarkup(outcome.model);
  send('report');
}

/** The model with the link's own notes (districts it named that the page does not know, a year it could not run) under "What this is". */
export function withLinkNotes(model: ReportModel, notes: readonly string[]): ReportModel {
  if (notes.length === 0) return model;
  const lines = notes.map((n) => textLine({ section: 'about', item: 'About the link', district: '', town: '', year: null, source: '' }, n));
  return { ...model, lines: [...model.lines, ...lines] };
}
