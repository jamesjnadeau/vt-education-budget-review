import { describe, expect, it } from 'vitest';

import { SHARE_FIELDS } from '../share-link.ts';
import { buildDraftWorkbook, buildModelWorkbook } from './build.ts';
import { evaluate } from './evaluate.test-support.ts';
import { nodeIndex, isWorkedOut } from './nodes.ts';
import { starts, type Start } from './starts.test-support.ts';
import type { Cell, Workbook, WorkbookInput } from './types.ts';
import { toXlsx } from './write-xlsx.ts';

const LINK = 'https://example.org/model/?mode=2027&district=town%2Fmilton&spending=12000000';

const MODEL_NAMES = ['1 Start', '2 Students', '3 Weights', '4 Sparse areas', '5 Spending', '6 State figure', '7 Result', '8 New formula'];
const FOUNDATION_NAMES = ['1 Start', '2 Students', '3 Weights', '4 Sparse areas', '5 Spending', '6 State figure', '7 New formula'];

interface Case {
  readonly name: string;
  readonly start: Start;
  readonly input: WorkbookInput;
}

/** Every start on both pages, with a readable district name (the starts carry the id) and a link. */
const cases: Case[] = starts().flatMap((start) =>
  (['funding_taxes', 'foundation_best_guess'] as const).map((page) => ({
    name: `${start.name} (${page === 'funding_taxes' ? 'model' : 'foundation'} page)`,
    start,
    input: { ...start.input, page, link: LINK, districtName: start.input.districtName === null ? null : 'Milton' },
  })),
);

const cellsOf = (book: Workbook): Cell[] => book.sheets.flatMap((s) => s.rows.flatMap((r) => r.filter((c): c is Cell => c !== null)));
const isError = (v: unknown): boolean => typeof v === 'string' && v.startsWith('#');

describe('whole workbook', () => {
  it('has starts', () => {
    expect(cases.length).toBeGreaterThan(10);
  });

  it('names its sheets exactly', () => {
    for (const c of cases) {
      const names = buildDraftWorkbook(c.input).sheets.map((s) => s.name);
      const full = c.input.page === 'funding_taxes' ? MODEL_NAMES : FOUNDATION_NAMES;
      const expected = c.input.includeCompare ? full : full.filter((n) => !n.endsWith('New formula'));
      expect(names, c.name).toEqual(expected);
    }
    expect(cases.some((c) => c.input.includeCompare && c.input.page === 'funding_taxes')).toBe(true);
    expect(cases.some((c) => c.input.includeCompare && c.input.page === 'foundation_best_guess')).toBe(true);
  });

  it('says why New formula is missing, and only then', () => {
    for (const c of cases) {
      const texts = cellsOf(buildDraftWorkbook(c.input)).map((x) => x.value);
      const line = 'The New formula sheet is not here because that step was not filled in.';
      expect(texts.includes(line), c.name).toBe(!c.input.includeCompare);
    }
  });

  it('warns in example mode, and only then', () => {
    for (const c of cases) {
      const texts = cellsOf(buildDraftWorkbook(c.input)).map((x) => x.value);
      expect(texts.includes('These are made-up numbers. They are not Vermont law.'), c.name).toBe(c.input.mode.kind === 'example');
    }
  });

  it('holds the start sheet words', () => {
    const c = cases.find((x) => x.input.mode.kind === 'live' && x.input.mode.adjusted && x.input.page === 'funding_taxes')!;
    const start = buildDraftWorkbook(c.input).sheets[0]!;
    const texts = start.rows.flatMap((r) => r.map((x) => x?.value));
    expect(texts).toContain('Funding & Taxes what-if');
    expect(texts).toContain('Fiscal year 2026, adjusted option');
    expect(texts).toContain(c.input.yearStatus);
    expect(texts).toContain('December 29, 2026');
    expect(texts).toContain('To open this what-if on the site, copy this link into your browser');
    expect(texts).toContain(LINK);
    expect(texts).toContain('#N/A means a yellow cell still needs a number.');
    expect(texts).toContain('Each year has its own rules, so this workbook is for one tax year. To try another year, go back to the site.');
    const none = cases.find((x) => x.input.districtName === null)!;
    expect(buildDraftWorkbook(none.input).sheets[0]!.rows.flatMap((r) => r.map((x) => x?.value))).toContain('No district loaded');
  });

  it('loses no worked-out node', () => {
    for (const c of cases) {
      const book = buildDraftWorkbook(c.input);
      const named = new Set(cellsOf(book).flatMap((x) => x.nodes ?? []));
      const index = nodeIndex(c.input.computed);
      const missing = [...index].filter(([name, node]) => isWorkedOut(c.input.computed.result.ctx, node) && !named.has(name)).map(([n]) => n);
      expect(missing, c.name).toEqual([]);
    }
  });

  it('stores the value the formula works out to', () => {
    for (const c of cases) {
      const book = buildDraftWorkbook(c.input);
      const got = evaluate(book);
      const bad: string[] = [];
      for (const cell of cellsOf(book)) {
        if (cell.formula === undefined || cell.id === undefined || cell.value === undefined || cell.value === null) continue;
        const v = got(cell.id);
        const same = typeof cell.value === 'number' && typeof v === 'number' ? Math.abs(cell.value - v) <= 1e-9 * Math.max(1, Math.abs(v)) : cell.value === v;
        if (!same) bad.push(`${cell.id}: stored ${String(cell.value)}, worked out ${String(v)}`);
      }
      expect(bad, c.name).toEqual([]);
    }
  });

  it('never turns a blank into 0: the billed rates are #N/A where the site has none', () => {
    const BILLED = /^(result\.billed|compare\.billed_rate@\d{4})$/;
    let checked = 0;
    let blanks = 0;
    for (const c of cases) {
      const book = buildDraftWorkbook(c.input);
      const cells = cellsOf(book).filter((x) => x.id !== undefined && (x.nodes ?? []).some((n) => BILLED.test(n)));
      const boxes = cellsOf(book).flatMap((x) => (x.id?.startsWith('box.') ? [x.id.slice(4)] : []));
      for (const box of boxes) {
        const got = evaluate(book, { [`box.${box}`]: null });
        const index = nodeIndex(c.start.rerun({ [box]: '' }));
        for (const cell of cells) {
          const name = (cell.nodes ?? []).find((n) => BILLED.test(n) && index.has(n));
          if (name === undefined) continue;
          const site = (index.get(name) as { value: number | null }).value;
          const v = got(cell.id as string);
          checked++;
          if (site === null) {
            blanks++;
            expect(isError(v), `${c.name}: ${box} blank, ${cell.id} is ${String(v)}`).toBe(true);
          } else {
            expect(typeof v, `${c.name}: ${box} blank, ${cell.id} is ${String(v)}`).toBe('number');
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
    expect(blanks).toBeGreaterThan(0);
  }, 600_000);

  it('has only box ids a share link carries', () => {
    const known = new Set(SHARE_FIELDS.map((f) => f.id));
    const unknown = new Set<string>();
    for (const c of cases) {
      for (const cell of cellsOf(buildDraftWorkbook(c.input))) {
        if (cell.id?.startsWith('box.') && !known.has(cell.id.slice(4)) && cell.id !== 'box.prior-year-membership') unknown.add(cell.id);
      }
    }
    expect([...unknown]).toEqual([]);
  });

  it('shows no internal id outside the link, and no bad word', () => {
    for (const c of cases) {
      for (const cell of cellsOf(buildDraftWorkbook(c.input))) {
        const text = [typeof cell.value === 'string' ? cell.value : '', cell.formula ?? ''].join(' ');
        if (cell.value !== LINK) expect(text, c.name).not.toMatch(/\b(ud|town|su)\//);
        expect(text, c.name).not.toMatch(/saving|better|worse/i);
      }
    }
  });

  it('writes a file that reads back with the same sheets', async () => {
    const { default: readXlsxFile } = await import('read-excel-file/node');
    for (const c of cases.filter((x) => x.input.page === 'funding_taxes' || x.input.includeCompare)) {
      const book = buildModelWorkbook(c.input);
      const blob = await toXlsx(book);
      const back = (await readXlsxFile(Buffer.from(await blob.arrayBuffer()))) as unknown as Array<{ sheet: string }>;
      expect(back.map((s) => s.sheet), c.name).toEqual(book.sheets.map((s) => s.name));
    }
  }, 300_000);
});
