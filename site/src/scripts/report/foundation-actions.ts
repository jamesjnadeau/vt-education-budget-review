/**
 * /model/foundation/'s two export buttons, "Open printable report" and
 * "Download CSV" (components/ResultsActions.astro, in the page's last step).
 * The shared page script loads this file with a dynamic import on that page
 * only, so /model/ never downloads it. Both buttons read the page through
 * `ModelTool.exportState()` at click time.
 */
import { track } from '../../lib/track.ts';
import { AIR_PARAMETER_FILE, buildAirCardModel } from '../air-card.ts';
import { AIR_TYPED_IDS, typedCountsFrom } from '../air-card-view.ts';
import { liveSets, type FoundationExportState, type ModelTool, type RawParameterSet } from '../model-tool.ts';
import { foundationSetOf, toParameterSet } from '../foundation-params.ts';
import { shareUrl } from '../share-link.ts';
import { ACTION_WORDS, browserDownload, downloadCsv, openReport, reportBase } from './export-dom.ts';
import { foundationReport } from './foundation-report.ts';
import { foundationReportUrl } from './report-links.ts';
import { localDate, reportCsv, reportFilename, statusToken } from './report-model.ts';

/** The tax year's parameter file for the state's mode; null in example mode. */
function yearSet(state: FoundationExportState, sets: readonly RawParameterSet[]): RawParameterSet | null {
  if (state.mode.kind === 'example') return null;
  const year = state.mode.year;
  return liveSets([...sets]).find((s) => s.fiscal_year === year) ?? null;
}

export function attachFoundationActions(root: HTMLElement, tool: ModelTool): void {
  const reportButton = document.getElementById('foundation-report-open');
  const csvButton = document.getElementById('foundation-csv');
  const status = document.getElementById('foundation-actions-status');
  const dataBuilt = root.querySelector<HTMLElement>('[data-results-actions]')?.dataset.built ?? '';
  const sets = window.__VT_PARAMETERS__ ?? [];
  const say = (text: string): void => {
    if (status && status.textContent !== text) status.textContent = text;
  };
  /** The picker's own name for the loaded district. */
  const districtName = (slug: string | null): string | null => {
    if (slug === null) return null;
    const picker = document.getElementById('load-entity') as HTMLSelectElement | null;
    const option = picker?.selectedOptions[0];
    return option !== undefined && option.value === slug ? (option.textContent ?? '').trim() || null : null;
  };

  reportButton?.addEventListener('click', () => {
    const state = tool.exportState();
    if (state === null) {
      say(ACTION_WORDS.noResult);
      return;
    }
    say('');
    const set = yearSet(state, sets);
    const token = statusToken(set ?? { status: 'draft', unverified_count: 0 });
    const url = foundationReportUrl(reportBase(location.origin, location.pathname), state.scenario, state.estimated, state.lowerLimits, {
      token,
      filled: state.filled,
    });
    openReport(url, window);
  });

  csvButton?.addEventListener('click', () => {
    const state = tool.exportState();
    if (state === null) {
      say(ACTION_WORDS.noResult);
      return;
    }
    say('');
    const now = new Date();
    const set = yearSet(state, sets);
    const airRaw = sets.find((s) => s.file !== undefined && AIR_PARAMETER_FILE.test(s.file));
    const air = buildAirCardModel({
      entity: state.district,
      data: window.__VT_COMBINER__,
      set: airRaw ? toParameterSet(airRaw) : null,
      series: window.__VT_DEFLATOR__ ?? null,
      typed: typedCountsFrom(AIR_TYPED_IDS.map((id) => state.scenario[id] ?? '')),
    });
    const model = foundationReport({
      computed: state.computed,
      mode: state.mode,
      set,
      foundationSet: foundationSetOf(sets),
      scenario: state.scenario,
      estimates: state.estimates,
      filled: state.filled,
      district: state.district,
      districtName: districtName(state.district),
      link: shareUrl(`${location.origin}${location.pathname}`, state.scenario, state.estimated, state.lowerLimits),
      dataBuilt,
      linkToken: null,
      now,
      air,
      densitySource: state.densitySource,
    });
    downloadCsv(reportCsv(model), reportFilename('foundation_best_guess', model.fiscalYear, localDate(now)), browserDownload());
    track('results_exported', { format: 'csv' }, { page: 'foundation_best_guess' });
  });
}
