/**
 * The "Download Excel" buttons on /model/ and /model/foundation/: check the step is finished, make the
 * workbook, save it, then say so to analytics. The workbook code and the library load on click only
 * (dynamic imports), so a page that is never exported never downloads them. The click is `onExcelClick`
 * over small deps, so a node test can run it with fakes.
 */
import { track, type PageId } from '../../lib/track.ts';
import type { Mode } from '../adjusted-mode.ts';
import { nameOf } from '../combiner-view.ts';
import type { FoundationExportState, ModelTool, RawParameterSet } from '../model-tool.ts';
import { liveSets } from '../model-tool.ts';
import { shareUrl } from '../share-link.ts';
import { missingFor, type ExcelStep } from '../workbook/finished.ts';
import type { Workbook, WorkbookInput } from '../workbook/types.ts';
import { ACTION_WORDS, browserDownload, downloadBlob } from './export-dom.ts';
import { localDate, yearStatusWords } from './report-model.ts';

export const EXCEL_WORDS = {
  making: 'Making your workbook…',
  failed: 'Something went wrong and the file was not made. Please try again.',
} as const;

export interface ExcelDeps {
  page: PageId;
  exportState(): FoundationExportState | null;
  /** The display name of a loaded district's slug; null when there is none. */
  districtName(slug: string | null): string | null;
  /** The tax year's status as the Start sheet says it. */
  yearStatus(state: FoundationExportState): string;
  /** The link that reopens the page with these choices. */
  link(state: FoundationExportState): string;
  build(input: WorkbookInput): Promise<Workbook>;
  write(book: Workbook): Promise<Blob>;
  download(blob: Blob, fileName: string): void;
  say(text: string): void;
  /** Disable (true) or enable (false) the button. */
  setBusy(busy: boolean): void;
  track: typeof track;
  now(): Date;
}

/** `funding-taxes-fy2027-2026-12-29.xlsx`, `…-fy2026-adjusted-…`, `…-example-…`. */
export function excelFilename(page: PageId, mode: Mode, madeOn: string): string {
  const base = page === 'funding_taxes' ? 'funding-taxes' : 'foundation-best-guess';
  const year = mode.kind === 'example' ? 'example' : `fy${mode.year}${mode.adjusted ? '-adjusted' : ''}`;
  return `${base}-${year}-${madeOn}.xlsx`;
}

/** Clicks that are running now, by their deps: a second click on the same button does nothing. */
const running = new WeakSet<object>();

export async function onExcelClick(step: ExcelStep, deps: ExcelDeps): Promise<void> {
  if (running.has(deps)) return;
  const state = deps.exportState();
  if (state === null) {
    deps.say(ACTION_WORDS.noResult);
    return;
  }
  const { computed, scenario } = state;
  const missing = missingFor(step, deps.page, computed, scenario);
  if (missing !== null) {
    deps.say(missing);
    return;
  }
  running.add(deps);
  deps.say(EXCEL_WORDS.making);
  deps.setBusy(true);
  try {
    const now = deps.now();
    const madeOn = localDate(now);
    const input: WorkbookInput = {
      page: deps.page,
      mode: state.mode,
      computed,
      scenario,
      estimates: state.estimates,
      filled: state.filled,
      stateLoad: state.stateLoad,
      districtName: deps.districtName(state.district),
      yearStatus: deps.yearStatus(state),
      link: deps.link(state),
      madeOn,
      // The Result button adds New formula only when it is finished too.
      includeCompare: step === 'compare' || (computed.result.compare !== null && missingFor('compare', deps.page, computed, scenario) === null),
    };
    const blob = await deps.write(await deps.build(input));
    deps.download(blob, excelFilename(deps.page, state.mode, madeOn));
    deps.say('');
    deps.track('results_exported', { format: 'xlsx' }, { page: deps.page });
  } catch {
    deps.say(EXCEL_WORDS.failed);
  } finally {
    running.delete(deps);
    deps.setBusy(false);
  }
}

/**
 * Wire the page's `[data-excel]` buttons (value `result` or `compare`); each says things in
 * the element its `aria-describedby` names. Reads the page through `ModelTool.exportState()` at click time.
 */
export function attachExcelActions(root: HTMLElement, tool: ModelTool): void {
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-excel]')];
  if (buttons.length === 0) return;
  const page: PageId = root.dataset.page === 'foundation_best_guess' ? 'foundation_best_guess' : 'funding_taxes';
  const sets: readonly RawParameterSet[] = window.__VT_PARAMETERS__ ?? [];
  const depsFor = (button: HTMLButtonElement): ExcelDeps => ({
    page,
    exportState: () => tool.exportState(),
    districtName: (slug) => (slug === null || window.__VT_COMBINER__ === undefined ? null : nameOf(slug, window.__VT_COMBINER__)),
    yearStatus: (state) => {
      if (state.mode.kind === 'example') return 'Example numbers';
      const year = state.mode.year;
      const set = liveSets([...sets]).find((s) => s.fiscal_year === year);
      return set === undefined ? `FY${year}` : `FY${year}, ${yearStatusWords(set)}`;
    },
    link: (state) => shareUrl(`${location.origin}${location.pathname}`, state.scenario, state.estimated, state.lowerLimits),
    build: async (input) => (await import('../workbook/build.ts')).buildModelWorkbook(input),
    write: async (book) => (await import('../workbook/write-xlsx.ts')).toXlsx(book),
    download: (blob, name) => downloadBlob(blob, name, browserDownload()),
    say: (text) => {
      // The button's own status line, named by its aria-describedby.
      const line = document.getElementById(button.getAttribute('aria-describedby') ?? '');
      if (line && line.textContent !== text) line.textContent = text;
    },
    setBusy: (busy) => {
      button.disabled = busy;
    },
    track,
    now: () => new Date(),
  });
  for (const button of buttons) {
    const step: ExcelStep = button.dataset.excel === 'compare' ? 'compare' : 'result';
    const deps = depsFor(button);
    button.addEventListener('click', () => void onExcelClick(step, deps));
  }
}
