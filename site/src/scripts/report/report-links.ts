/**
 * The report pages' links.
 *
 * A report link is the page's own share link (the combiner's `encodeCombiner`,
 * the foundation page's `encodeScenario`) with the report path, plus up to
 * three report-only params (Q26):
 *   - `ps`: the year's status when the link was made (`statusToken`), so the
 *     report can say when it changed (Q23).
 *   - `district`: the district loaded on the foundation page, so the report can
 *     name it. Since links carry the district (plan 2026-12-20-model-matches-state,
 *     Task 9), `district` is also the share field for the picker (`load-entity`),
 *     so the back link keeps it.
 *   - `filled`: the foundation boxes the page filled from the State's files,
 *     by share-param name (like `est`), so the report can put them under
 *     "Numbers from the State".
 * Neither share decoder knows `ps` or `filled` and both ignore unknown params, so a
 * report link pasted onto a wizard page still opens as a share link.
 */
import { encodeCombiner, type CombinerShareInput } from '../combiner-share.ts';
import { SHARE_FIELDS, encodeScenario, type Scenario } from '../share-link.ts';

export const REPORT_PARAMS = { status: 'ps', district: 'district', filled: 'filled' } as const;

/** The params the back link drops: the report's own. `district` stays, as the page's share field. */
const REPORT_ONLY: ReadonlySet<string> = new Set([REPORT_PARAMS.status, REPORT_PARAMS.filled]);

/** The combiner report's URL: `base` ends `/combiner/report/`; the share query, then `ps`. */
export function combinerReportUrl(base: string, state: CombinerShareInput, token: string): string {
  const params = new URLSearchParams(encodeCombiner(state));
  params.set(REPORT_PARAMS.status, token);
  return `${base}?${params.toString()}`;
}

/** The foundation report's URL: `base` ends `/model/foundation/report/`; the share query, then the three report params. */
export function foundationReportUrl(
  base: string,
  scenario: Scenario,
  estimated: ReadonlySet<string>,
  lowerLimits: ReadonlySet<string>,
  extra: { token: string; district: string | null; filled: ReadonlySet<string> },
): string {
  const params = new URLSearchParams(encodeScenario(scenario, estimated, lowerLimits));
  params.set(REPORT_PARAMS.status, extra.token);
  if (extra.district !== null && extra.district.trim() !== '') params.set(REPORT_PARAMS.district, extra.district);
  const filled = SHARE_FIELDS.filter((f) => extra.filled.has(f.id)).map((f) => f.param);
  if (filled.length > 0) params.set(REPORT_PARAMS.filled, filled.join(','));
  return `${base}?${params.toString()}`;
}

/**
 * The link back from a report to its page: the same query without the report-only
 * params `ps` and `filled` (the rest, `district` included, kept byte for byte),
 * `/report/` taken off the path, no `#`.
 */
export function backLink(reportUrl: string): string {
  const hashless = reportUrl.split('#')[0] ?? '';
  const at = hashless.indexOf('?');
  const path = (at < 0 ? hashless : hashless.slice(0, at)).replace(/\/report\/?$/, '/');
  const query = at < 0 ? '' : hashless.slice(at + 1);
  const kept = query.split('&').filter((part) => {
    if (part === '') return false;
    const key = decodeURIComponent((part.split('=')[0] ?? '').replace(/\+/g, ' '));
    return !REPORT_ONLY.has(key);
  });
  return kept.length === 0 ? path : `${path}?${kept.join('&')}`;
}

/** The report-only params a query carries: the status token, the loaded district, the filled boxes by DOM id. */
export function decodeReportExtras(query: string): { token: string | null; district: string | null; filled: Set<string> } {
  const params = new URLSearchParams(query);
  const text = (key: string): string | null => {
    const value = (params.get(key) ?? '').trim();
    return value === '' ? null : value;
  };
  const names = new Set((params.get(REPORT_PARAMS.filled) ?? '').split(',').map((n) => n.trim()));
  const filled = new Set(SHARE_FIELDS.filter((f) => names.has(f.param)).map((f) => f.id));
  return { token: text(REPORT_PARAMS.status), district: text(REPORT_PARAMS.district), filled };
}
