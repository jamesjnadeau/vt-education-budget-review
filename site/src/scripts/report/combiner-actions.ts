/**
 * The combiner's two export buttons on the Result step, "Open printable report"
 * and "Download CSV" (components/ResultsActions.astro). The island hands in a
 * reader of what the page holds now (`read`); null while the plan does not run.
 * The report opens its own page from the link (`rebuildCombiner`); the CSV is
 * drawn here from the page's own run (`combinerReport`).
 */
import { track } from '../../lib/track.ts';
import { shareCombinerUrl, type CombinerShareInput } from '../combiner-share.ts';
import { combinerReport, type CombinerReportInput } from './combiner-report.ts';
import { ACTION_WORDS, browserDownload, downloadCsv, openReport, reportBase } from './export-dom.ts';
import { combinerReportUrl } from './report-links.ts';
import { localDate, reportCsv, reportFilename, statusToken } from './report-model.ts';

/** What the page holds at click time: the link's state (ticked towns included) and the report's objects. */
export interface CombinerLive {
  share: CombinerShareInput;
  report: Omit<CombinerReportInput, 'link' | 'dataBuilt' | 'linkToken' | 'now'>;
}

export function attachCombinerActions(root: HTMLElement, read: () => CombinerLive | null): void {
  const reportButton = document.getElementById('combiner-report-open');
  const csvButton = document.getElementById('combiner-csv');
  const status = document.getElementById('combiner-actions-status');
  const dataBuilt = root.querySelector<HTMLElement>('[data-results-actions]')?.dataset.built ?? '';
  const say = (text: string): void => {
    if (status && status.textContent !== text) status.textContent = text;
  };

  reportButton?.addEventListener('click', () => {
    const live = read();
    if (live === null) {
      say(ACTION_WORDS.noResult);
      return;
    }
    say('');
    openReport(combinerReportUrl(reportBase(location.origin, location.pathname), live.share, statusToken(live.report.set)), window);
  });

  csvButton?.addEventListener('click', () => {
    const live = read();
    if (live === null) {
      say(ACTION_WORDS.noResult);
      return;
    }
    say('');
    const now = new Date();
    const model = combinerReport({
      ...live.report,
      link: shareCombinerUrl(`${location.origin}${location.pathname}`, live.share),
      dataBuilt,
      linkToken: null,
      now,
    });
    downloadCsv(reportCsv(model), reportFilename('combiner', live.report.data.fiscal_year, localDate(now)), browserDownload());
    track('results_exported', { format: 'csv' }, { page: 'combiner' });
  });
}
