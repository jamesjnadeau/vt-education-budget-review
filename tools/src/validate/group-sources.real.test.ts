import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import type { GroupingsDoc } from '../committees.ts';
import { readGroupSources } from '../group-sources.ts';
import { PATHS } from '../paths.ts';
import { checkGroupSources } from './group-sources.ts';
import { validateAgainst } from './schemas.ts';

// The real registry/group-sources.yaml, not fixtures. Never skips: if the file is gone, this fails.
const data = readGroupSources(PATHS.groupSources);
const raw = parse(readFileSync(PATHS.groupSources, 'utf8')) as unknown;
const roster = (parse(readFileSync(PATHS.groupings, 'utf8')) as GroupingsDoc).reassignment;
const committeeNumbers = roster?.roster_published ? (roster.committees ?? []).map((c) => c.number) : [];
const sites = (n: number) => data.groups.find((g) => g.group === n)?.sites ?? [];
const allDistricts = data.groups.flatMap((g) => g.sites.flatMap((s) => s.districts));

describe('registry/group-sources.yaml', () => {
  it('validates against the schema', () => {
    expect(validateAgainst('group-sources', raw)).toEqual([]);
  });

  it('has no errors against the published committees', () => {
    // A committee with no sites is only a warning (spec goal: a new group must not block a deploy),
    // so this asserts on errors alone. `npm run validate` prints the warnings.
    const findings = checkGroupSources(raw, 'registry/group-sources.yaml', committeeNumbers);
    expect(findings.filter((f) => f.severity === 'error')).toEqual([]);
  });

  it('is entirely unchecked', () => {
    for (const g of data.groups) for (const s of g.sites) expect(s.verified, `${g.group} ${s.url}`).toBe(false);
  });

  it('cites the VLC directory as a registered intake document', () => {
    const doc = data.documents.find((d) => d.id === 'vlc-directory-2026-10-09');
    expect(doc).toBeDefined();
    const provenance = parse(readFileSync(join(PATHS.intake, 'vlc-act170', 'provenance.yaml'), 'utf8')) as {
      artifacts: { source_url: string }[];
    };
    expect(provenance.artifacts.map((a) => a.source_url)).toContain(doc!.url);
  });

  it('keeps the directory facts pinned from the PDF', () => {
    const ccsu = 'https://www.ccsuvt.net/act-170-school-transformation';
    expect(sites(10).find((s) => s.url === ccsu)?.districts).toEqual([
      'Cabot School District',
      'Danville School District',
      'Peacham School District',
    ]);
    expect(sites(11).some((s) => s.url === ccsu)).toBe(true);
    expect(sites(20).some((s) => s.url === ccsu)).toBe(true);
    expect(sites(17)).toHaveLength(4);
  });

  it('keeps district names with special characters exactly as the directory writes them', () => {
    expect(allDistricts).toContain('Mount Anthony Union High School District #14');
    expect(allDistricts).toContain('Lamoille North MUSD & Lamoille USD');
    expect(allDistricts).toContain('Waits River Valley Union School District #36.');
  });
});
