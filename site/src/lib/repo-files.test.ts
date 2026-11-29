import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { githubFileUrl, intakeFilePath } from './repo-files.ts';

const repoRoot = resolve(import.meta.dirname, '../../..');
const REPO = 'https://github.com/jamesjnadeau/vt-education-budget-review';

describe('githubFileUrl', () => {
  it('links to the file on main, encoding spaces but keeping slashes', () => {
    expect(githubFileUrl('intake/su-x/fy2024/ACSD Budget Book FY24.pdf', REPO)).toBe(
      `${REPO}/blob/main/intake/su-x/fy2024/ACSD%20Budget%20Book%20FY24.pdf`,
    );
  });

  it('falls back to the public repo when no repository URL is configured', () => {
    expect(githubFileUrl('warehouse/a.yaml', null)).toBe(`${REPO}/blob/main/warehouse/a.yaml`);
  });

  it('builds intake paths with the slug slash replaced by a hyphen', () => {
    expect(intakeFilePath('su/addison-central', 2023, 'a.pdf')).toBe('intake/su-addison-central/fy2023/a.pdf');
  });
});

const coveragePath = resolve(import.meta.dirname, '../generated/coverage.json');

describe.skipIf(!existsSync(coveragePath))('every budget file linked from an SU page exists', () => {
  const coverage = JSON.parse(readFileSync(coveragePath, 'utf8')) as {
    cells: Array<{ entity: string; fiscalYear: number; warehouseFile: string | null; intakeFiles: string[] }>;
  };
  it('points at real files', () => {
    const paths = coverage.cells.flatMap((c) =>
      c.warehouseFile ? [c.warehouseFile] : c.intakeFiles.map((f) => intakeFilePath(c.entity, c.fiscalYear, f)),
    );
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.filter((p) => !existsSync(resolve(repoRoot, p)))).toEqual([]);
  });
});
