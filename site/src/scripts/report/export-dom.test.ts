import { describe, expect, it } from 'vitest';

import { ACTION_WORDS, downloadBlob, downloadCsv, openReport } from './export-dom.ts';

describe('export-dom', () => {
  it('downloadCsv makes a CSV blob, clicks a link named for the file, and lets the URL go', async () => {
    let blob: Blob | null = null;
    const revoked: string[] = [];
    const appended: unknown[] = [];
    const link = { href: '', download: '', clicks: 0, removed: false, click() { this.clicks += 1; }, remove() { this.removed = true; } };
    downloadCsv('\uFEFFa,b\n1,2\n', 'combiner-fy2026-2026-12-19.csv', {
      createUrl: (b) => {
        blob = b;
        return 'blob:x';
      },
      revokeUrl: (u) => revoked.push(u),
      doc: { createElement: () => link, body: { append: (n) => appended.push(n) } },
    });
    expect(blob).not.toBeNull();
    const made = blob as unknown as Blob;
    expect(made.type).toBe('text/csv;charset=utf-8');
    expect(new TextDecoder('utf-8', { ignoreBOM: true }).decode(await made.arrayBuffer())).toBe('\uFEFFa,b\n1,2\n');
    expect(link.href).toBe('blob:x');
    expect(link.download).toBe('combiner-fy2026-2026-12-19.csv');
    expect(link.clicks).toBe(1);
    expect(link.removed).toBe(true);
    expect(appended).toEqual([link]);
    expect(revoked).toEqual(['blob:x']);
  });

  it('downloadBlob saves the blob it is given under the file name', () => {
    const blob = new Blob(['x'], { type: 'application/octet-stream' });
    const made: Blob[] = [];
    const revoked: string[] = [];
    const link = { href: '', download: '', clicks: 0, removed: false, click() { this.clicks += 1; }, remove() { this.removed = true; } };
    downloadBlob(blob, 'book.xlsx', {
      createUrl: (b) => {
        made.push(b);
        return 'blob:y';
      },
      revokeUrl: (u) => revoked.push(u),
      doc: { createElement: () => link, body: { append: () => {} } },
    });
    expect(made).toEqual([blob]);
    expect(link.href).toBe('blob:y');
    expect(link.download).toBe('book.xlsx');
    expect(link.clicks).toBe(1);
    expect(link.removed).toBe(true);
    expect(revoked).toEqual(['blob:y']);
  });

  it('openReport opens a new tab with noopener', () => {
    const calls: string[][] = [];
    openReport('https://x/combiner/report/?y=2026', { open: (...args: string[]) => calls.push(args) });
    expect(calls).toEqual([['https://x/combiner/report/?y=2026', '_blank', 'noopener']]);
  });

  it('says what the buttons do in plain words', () => {
    expect(ACTION_WORDS).toEqual({
      report: 'Open printable report',
      csv: 'Download CSV',
      help: 'The report opens in a new tab, ready to print or save as a PDF. The CSV file opens in a spreadsheet, like Excel or Google Sheets.',
      noResult: 'Fill in the steps first. There is nothing to save yet.',
    });
  });
});
