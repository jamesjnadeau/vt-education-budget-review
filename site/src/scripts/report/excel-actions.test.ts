import { describe, expect, it, vi } from 'vitest';

import type { PageId } from '../../lib/track.ts';
import type { FoundationExportState } from '../model-tool.ts';
import { starts } from '../workbook/starts.test-support.ts';
import type { Workbook } from '../workbook/types.ts';
import { attachExcelActions, excelFilename, onExcelClick, type ExcelDeps } from './excel-actions.ts';

const start = starts().find((s) => s.name === 'FY2027')!;

const STATE: FoundationExportState = {
  scenario: start.input.scenario,
  estimated: new Set(),
  lowerLimits: new Set(),
  estimates: new Map(),
  filled: new Set(),
  district: null,
  mode: start.input.mode,
  result: start.input.computed.result,
  computed: start.input.computed,
  densitySource: null,
  stateLoad: null,
};

const BOOK: Workbook = { sheets: [] };

function fake(over: Partial<ExcelDeps> = {}) {
  const log = { said: [] as string[], busy: [] as boolean[], tracked: [] as unknown[][], files: [] as string[], built: 0 };
  const deps: ExcelDeps = {
    page: 'funding_taxes',
    exportState: () => STATE,
    districtName: () => null,
    yearStatus: () => 'FY2027',
    link: () => 'https://x/model/',
    build: async () => {
      log.built += 1;
      return BOOK;
    },
    write: async () => new Blob(['x']),
    download: (_blob, name) => {
      log.files.push(name);
    },
    say: (t) => log.said.push(t),
    setBusy: (b) => log.busy.push(b),
    track: (...args: unknown[]) => log.tracked.push(args),
    now: () => new Date(2026, 11, 29, 10),
    ...over,
  };
  return { deps, log };
}

describe('excelFilename', () => {
  it('names the file for the page, year and day', () => {
    expect(excelFilename('funding_taxes', { kind: 'live', year: 2027, adjusted: false }, '2026-12-29')).toBe('funding-taxes-fy2027-2026-12-29.xlsx');
    expect(excelFilename('foundation_best_guess', { kind: 'live', year: 2026, adjusted: true }, '2026-12-29')).toBe(
      'foundation-best-guess-fy2026-adjusted-2026-12-29.xlsx',
    );
    expect(excelFilename('funding_taxes', { kind: 'example' }, '2026-12-29')).toBe('funding-taxes-example-2026-12-29.xlsx');
  });
});

describe('attachExcelActions', () => {
  it('finds buttons by data-excel and writes to the status element each names with aria-describedby', () => {
    const statuses: Record<string, { textContent: string }> = {
      'excel-result-status': { textContent: '' },
      'excel-compare-status': { textContent: '' },
    };
    const button = (step: string, describedBy: string) => {
      const listeners: Array<() => void> = [];
      return {
        dataset: { excel: step },
        disabled: false,
        getAttribute: (n: string) => (n === 'aria-describedby' ? describedBy : null),
        addEventListener: (_t: string, f: () => void) => listeners.push(f),
        click: () => listeners.forEach((f) => f()),
      };
    };
    const result = button('result', 'excel-result-status');
    const compare = button('compare', 'excel-compare-status');
    const queried: string[] = [];
    vi.stubGlobal('document', {
      querySelectorAll: (sel: string) => {
        queried.push(sel);
        return sel === '[data-excel]' ? [result, compare] : [];
      },
      getElementById: (id: string) => statuses[id] ?? null,
    });
    vi.stubGlobal('window', {});
    try {
      attachExcelActions({ dataset: {} } as unknown as HTMLElement, { resetDistrict: () => false, exportState: () => null });
      expect(queried).toEqual(['[data-excel]']);
      compare.click();
      expect(statuses['excel-compare-status']!.textContent).toBe('Fill in the steps first. There is nothing to save yet.');
      expect(statuses['excel-result-status']!.textContent).toBe('');
      result.click();
      expect(statuses['excel-result-status']!.textContent).toBe('Fill in the steps first. There is nothing to save yet.');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('onExcelClick', () => {
  it('makes the file, clears the line, and sends one event with the page', async () => {
    const { deps, log } = fake();
    await onExcelClick('result', deps);
    expect(log.said[0]).toBe('Making your workbook…');
    expect(log.said.at(-1)).toBe('');
    expect(log.busy).toEqual([true, false]);
    expect(log.files).toEqual(['funding-taxes-fy2027-2026-12-29.xlsx']);
    expect(log.tracked).toEqual([['results_exported', { format: 'xlsx' }, { page: 'funding_taxes' as PageId }]]);
  });

  it('does nothing on a second click while the first runs', async () => {
    let release: () => void = () => {};
    const gate = new Promise<Blob>((r) => {
      release = () => r(new Blob(['x']));
    });
    const { deps, log } = fake({ write: () => gate });
    const first = onExcelClick('result', deps);
    await onExcelClick('result', deps);
    expect(log.built).toBe(1);
    release();
    await first;
    expect(log.files).toHaveLength(1);
    expect(log.tracked).toHaveLength(1);
  });

  it('shows a plain message, enables the button and sends no event when write fails', async () => {
    const { deps, log } = fake({
      write: async () => {
        throw new Error('library did not load');
      },
    });
    await onExcelClick('result', deps);
    expect(log.said.at(-1)).toBe('Something went wrong and the file was not made. Please try again.');
    expect(log.busy).toEqual([true, false]);
    expect(log.files).toEqual([]);
    expect(log.tracked).toEqual([]);
  });

  it('says what is blank and makes nothing when the step is not finished', async () => {
    const computed = start.rerun({ spending: '' });
    const scenario = { ...STATE.scenario };
    delete (scenario as Record<string, string>).spending;
    const blank = { ...STATE, scenario, computed, result: computed.result };
    const { deps, log } = fake({ exportState: () => blank });
    await onExcelClick('result', deps);
    expect(log.said).toEqual(['Education spending is blank. Fill it in, then download.']);
    expect(log.built).toBe(0);
    expect(log.tracked).toEqual([]);
  });

  it('says there is nothing to save when there is no result', async () => {
    const { deps, log } = fake({ exportState: () => null });
    await onExcelClick('result', deps);
    expect(log.said).toEqual(['Fill in the steps first. There is nothing to save yet.']);
  });

  it('builds with the district\'s display name and leaves New formula out when it is not finished', async () => {
    const seen: unknown[] = [];
    const scenario = { ...STATE.scenario };
    delete (scenario as Record<string, string>)['foundation-yield'];
    const computed = start.rerun({ 'foundation-yield': '' });
    const { deps } = fake({
      exportState: () => ({ ...STATE, scenario, computed, result: computed.result, district: 'town/milton' }),
      districtName: (slug) => (slug === 'town/milton' ? 'Milton' : null),
      build: async (input) => {
        seen.push(input);
        return BOOK;
      },
    });
    await onExcelClick('result', deps);
    const input = seen[0] as { districtName: string | null; includeCompare: boolean };
    expect(input.districtName).toBe('Milton');
    expect(input.includeCompare).toBe(false);
  });
});
