/**
 * The printable report page's body, drawn from one `ReportModel` (Q19): nine
 * sections in order, plain tables, every text escaped. The town table shows
 * only the ticked towns (Q3) and has no row cap (Q11); a figure the page shows
 * with no number is a dash with a numbered note under its table, giving the
 * reason in words. Pure: report-page.ts puts the string into the page.
 */
import { esc } from '../wizard/math-view.ts';
import { dayWords, showsNumber, type ReportLine, type ReportModel, type ReportPage } from './report-model.ts';

/** The report's section headings, in order (Q19). */
export const REPORT_HEADINGS: Record<ReportPage, readonly string[]> = {
  combiner: [
    'What this is',
    'Districts combined',
    'The result',
    'Town by town',
    'Numbers you typed',
    'Numbers from the State, and the laws behind them',
    'What this leaves out',
    'Where the numbers come from',
    'Open this what-if again',
  ],
  foundation_best_guess: [
    'What this is',
    'District',
    'The result',
    'The new formula, year by year',
    'Numbers you typed',
    'Numbers from the State, and the laws behind them',
    'What this leaves out',
    'Where the numbers come from',
    'Open this what-if again',
  ],
};

export const PRINT_WORDS = {
  print: 'Print or save as PDF',
  working: 'Working out the numbers…',
  noScript: 'This report needs JavaScript to work out the numbers.',
  back: 'Go back to the page',
} as const;

/** "About" items said in the report's own top lines or other sections, not repeated in the list. */
const ABOUT_ELSEWHERE = new Set(['Made on', 'Tax year', 'Data built on', 'Districts combined', 'District loaded', 'Link to this what-if', 'The numbers changed status', 'Towns shown', 'Left out']);

/** Numbered notes for one table: the same reason gets the same number. */
class Notes {
  private readonly reasons: string[] = [];
  mark(reason: string): number {
    const at = this.reasons.indexOf(reason);
    if (at >= 0) return at + 1;
    this.reasons.push(reason);
    return this.reasons.length;
  }
  markup(): string {
    return this.reasons.map((r, i) => `<p class="report-note">${i + 1}. ${esc(r)}</p>`).join('');
  }
}

/** A figure's cell: its words with the status word, or a dash with a note mark. */
function cell(line: ReportLine | undefined, notes: Notes): string {
  if (line === undefined) return '';
  if (line.value === '' && !showsNumber(line.shown)) {
    const words = line.whyBlank !== '' ? line.whyBlank : line.shown;
    const reason = /[.?!]$/.test(words) ? words : `${words.charAt(0).toUpperCase()}${words.slice(1)}.`;
    return `—<sup class="report-mark">${notes.mark(reason)}</sup>`;
  }
  const status = line.status !== '' && line.status !== 'worked out' ? ` (${line.status})` : '';
  return esc(`${line.shown}${status}`);
}

const unique = <T>(items: readonly T[]): T[] => [...new Set(items)];

function table(head: readonly string[], rows: readonly string[][], caption?: string): string {
  const th = head.map((h) => `<th scope="col">${esc(h)}</th>`).join('');
  const body = rows.map((r) => `<tr class="report-row">${r.map((c, i) => (i === 0 ? `<th scope="row">${c}</th>` : `<td>${c}</td>`)).join('')}</tr>`).join('');
  return `<table class="report-table">${caption === undefined ? '' : `<caption>${esc(caption)}</caption>`}<thead><tr>${th}</tr></thead><tbody>${body}</tbody></table>`;
}

/** Lines by item down the side and year across the top. */
function byYear(lines: readonly ReportLine[]): string {
  const notes = new Notes();
  const years = unique(lines.map((l) => l.year)).filter((y): y is number => y !== null);
  const rows = unique(lines.map((l) => l.item)).map((item) => [esc(item), ...years.map((y) => cell(lines.find((l) => l.item === item && l.year === y), notes))]);
  return table(['', ...years.map(String)], rows) + notes.markup();
}

/** One row per ticked town, one column per figure (the combiner's town table). */
function byTown(lines: readonly ReportLine[]): string {
  const notes = new Notes();
  const towns = unique(lines.map((l) => l.town));
  const items = unique(lines.map((l) => l.item));
  const rows = towns.map((town) => {
    const own = lines.filter((l) => l.town === town);
    return [esc(town), esc(own[0]?.district ?? ''), ...items.map((item) => cell(own.find((l) => l.item === item), notes))];
  });
  return table(['Town', 'District today', ...items], rows) + notes.markup();
}

/** The boxes' table: what each box is, its number (or why it is blank), where it came from. */
function boxes(lines: readonly ReportLine[]): string {
  if (lines.length === 0) return '<p>None.</p>';
  const rows = lines.map((l) => [esc(l.item), esc(l.shown !== '' ? l.shown : l.whyBlank), esc(l.from)]);
  return table(['Box', 'Number', 'Where it came from'], rows);
}

function law(lines: readonly ReportLine[]): string {
  if (lines.length === 0) return '';
  const rows = lines.map((l) => [esc(l.item), esc(l.shown !== '' ? l.shown : l.whyBlank), esc(l.status), esc(l.source)]);
  return table(['Number in the law', 'Number', 'Checked', 'Law'], rows, 'The law’s numbers these figures use');
}

const list = (lines: readonly ReportLine[], withItem: boolean): string =>
  lines.length === 0 ? '' : `<ul>${lines.map((l) => `<li>${withItem ? `<strong>${esc(l.item)}:</strong> ` : ''}${esc(l.note)}</li>`).join('')}</ul>`;

const section = (heading: string, body: string): string => `<section class="report-section"><h2>${esc(heading)}</h2>${body}</section>`;

export function reportMarkup(model: ReportModel): string {
  const h = REPORT_HEADINGS[model.page];
  const of = (s: ReportLine['section']): ReportLine[] => model.lines.filter((l) => l.section === s);
  const about = of('about');
  const aboutNote = (item: string): string | undefined => about.find((l) => l.item === item)?.note;
  const yearLine = model.fiscalYear === null ? model.yearStatus : `FY${model.fiscalYear}: ${model.yearStatus}`;

  const top =
    `<p class="report-meta">Made on ${esc(dayWords(model.madeOn))}</p>` +
    `<p class="report-meta">${esc(yearLine)}</p>` +
    `<p class="report-meta">Data built on ${esc(dayWords(model.dataBuilt))}</p>` +
    (model.statusNote === null ? '' : `<p class="report-status-note"><strong>${esc(model.statusNote)}</strong></p>`) +
    about
      .filter((l) => !ABOUT_ELSEWHERE.has(l.item))
      .map((l) => `<p>${l.item === 'What this is' ? '' : `<strong>${esc(l.item)}:</strong> `}${esc(l.note)}</p>`)
      .join('');

  const leftOut = about.filter((l) => l.item === 'Left out');
  const who =
    model.page === 'combiner'
      ? `${model.picked.length === 0 ? '<p>None.</p>' : `<ul>${model.picked.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>`}${leftOut.map((l) => `<p>${esc(l.note)}</p>`).join('')}`
      : `<p>${esc(aboutNote('District loaded') ?? model.picked[0] ?? 'No district loaded')}</p>`;

  const headline = of('headline');
  const result =
    headline.length === 0
      ? '<p>Not worked out.</p>'
      : headline.every((l) => l.year === null)
        ? (() => {
            const notes = new Notes();
            return `<dl class="report-facts">${headline.map((l) => `<dt>${esc(l.item)}</dt><dd>${cell(l, notes)}</dd>`).join('')}</dl>${notes.markup()}`;
          })()
        : byYear(headline);

  // A town-section line with no town (combiner: "Rate today is left blank for …") or no year (the
  // foundation page: the shared-town note) is a sentence beside the table, not a row. The combiner
  // puts it above its town table; the foundation page under its year table, after the billed rates.
  const isTownNote = (l: ReportLine): boolean => (model.page === 'combiner' ? l.town === '' : l.year === null);
  const ticked = of('town').filter((l) => l.ticked && !isTownNote(l));
  const townNotes = of('town')
    .filter((l) => l.ticked && isTownNote(l))
    .map((l) => `<p>${esc(l.note)}</p>`)
    .join('');
  const towns =
    ticked.length === 0
      ? '<p>No figures to show.</p>'
      : model.page === 'combiner'
        ? `${model.shownTowns === null ? '' : `<p>${esc(model.shownTowns.split('. Change this')[0] ?? model.shownTowns)}.</p>`}${townNotes}${byTown(ticked)}`
        : `${byYear(ticked)}${townNotes}`;

  const again =
    `<p><a href="${esc(model.link)}">${esc(model.link)}</a></p>` +
    '<p>This link opens the page with the same choices. The numbers are worked out again on that day’s data.</p>';

  return (
    `<article class="report"><h1>${esc(model.title)}</h1>` +
    section(h[0] ?? '', top) +
    section(h[1] ?? '', who) +
    section(h[2] ?? '', result) +
    section(h[3] ?? '', towns) +
    section(h[4] ?? '', boxes(of('typed'))) +
    section(h[5] ?? '', boxes(of('state')) + law(of('law'))) +
    section(h[6] ?? '', list(of('leaves_out'), true)) +
    section(h[7] ?? '', list(of('source'), true)) +
    section(h[8] ?? '', again) +
    '</article>'
  );
}
