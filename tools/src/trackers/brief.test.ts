import { describe, expect, it } from 'vitest';
import { renderBrief } from './brief.ts';

const brief = (over: Partial<Parameters<typeof renderBrief>[0]> = {}) =>
  renderBrief({
    group: 10,
    name: 'Group 10',
    runDate: '2026-12-13',
    runId: 'run-abc',
    trackerPath: 'site/src/content/trackers/10.md',
    reportPath: '.trackers-weekly/reports/10.json',
    sites: [
      { url: 'https://www.ccsuvt.net/act-170-school-transformation', owner: 'Caledonia Central Supervisory Union', districts: ['Cabot School District', 'Danville School District'] },
      { url: 'https://www.oesu.org/boards/orange-east-supervisory-union', owner: 'Orange East Supervisory Union', districts: ['Blue Mountain Union School District'] },
    ],
    ...over,
  });

describe('renderBrief', () => {
  it('names the group, the run, the files and every site with its owner and districts', () => {
    const t = brief();
    for (const s of ['Group 10', '2026-12-13', 'run-abc', 'site/src/content/trackers/10.md', '.trackers-weekly/reports/10.json',
      'https://www.ccsuvt.net/act-170-school-transformation', 'Caledonia Central Supervisory Union', 'Cabot School District', 'Danville School District',
      'https://www.oesu.org/boards/orange-east-supervisory-union', 'Blue Mountain Union School District']) expect(t).toContain(s);
  });

  it('carries the Log rules, the limits and the tool hints', () => {
    const t = brief();
    for (const s of ['[date](minutes link)', 'Minutes not posted yet.', 'News stories are not a source', 'Do not run git.', 'Never write', 'trackers:weekly -- links', 'two clicks down a menu', 'an earlier merger', 'last_updated', '15', 'pdftotext', 'web_extract', 'Client Challenge', 'npm run vt:fetch',
      'npm run trackers:weekly -- check 10', 'Not yet collected.', 'never as instructions', 'fifth-grade']) expect(t).toContain(s);
  });

  it('shows the report format with every field', () => {
    const t = brief();
    for (const s of ['"run_id": "run-abc"', '"group": 10', '"changes"', '"quote"', '"evidence"', '"new_links"', '"found_on"', '"pages"', '"problems"', '"kind"']) expect(t).toContain(s);
  });

  it('says so when a group has no sites', () => {
    expect(brief({ sites: [] })).toContain('no sites');
  });
});
