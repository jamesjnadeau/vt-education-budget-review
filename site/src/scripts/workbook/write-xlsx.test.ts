import { unzipSync, strFromU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { toXlsx } from './write-xlsx.js';
import type { Workbook } from './types.js';

async function files(book: Workbook): Promise<Record<string, string>> {
  const blob = await toXlsx(book);
  const zip = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(zip)) if (/\.xml$|\.rels$/.test(k)) out[k] = strFromU8(v);
  return out;
}

const one = (rows: Workbook['sheets'][number]['rows']): Workbook => ({
  sheets: [{ name: 'S', widths: [20, 12], rows }],
});

describe('toXlsx', () => {
  it('stores <f> and <v> for a formula with a value', async () => {
    const f = await files(one([[{ style: 'result', format: 'plain', formula: 'SUM(B1:B2)', value: 6 }]]));
    expect(f['xl/worksheets/sheet1.xml']).toMatch(/<f>SUM\(B1:B2\)<\/f>\s*<v>6<\/v>/);
  });

  it('stores <f> and no <v> for a formula with no value', async () => {
    const f = await files(one([[{ style: 'result', format: 'plain', formula: 'SUM(B1:B2)' }]]));
    const xml = f['xl/worksheets/sheet1.xml']!;
    expect(xml).toContain('<f>SUM(B1:B2)</f>');
    expect(xml).not.toContain('<v>');
  });

  it('marks a text formula t="str"', async () => {
    const f = await files(one([[{ style: 'result', format: 'text', formula: 'IF(1,"a","b")', value: 'a' }]]));
    expect(f['xl/worksheets/sheet1.xml']).toMatch(/<c [^>]*t="str"[^>]*>\s*<f>/);
  });

  it('writes a null entry with the yellow style and no <v>', async () => {
    const f = await files(one([[{ style: 'entry', format: 'students', value: null }]]));
    const xml = f['xl/worksheets/sheet1.xml']!;
    expect(xml).not.toContain('<v>');
    expect(xml).not.toContain('<f>');
    const s = xml.match(/<c [^>]*s="(\d+)"/);
    expect(s).not.toBeNull(); // a styled cell, not dropped
    const styles = f['xl/styles.xml']!;
    expect(styles.toLowerCase()).toContain('fff2b3');
    // the cell's xf points at a fill that is the yellow one
    const xfs = [...styles.match(/<cellXfs[\s\S]*?<\/cellXfs>/)![0].matchAll(/<xf [^>]*>/g)].map((m) => m[0]);
    const fillId = Number(xfs[Number(s![1])]!.match(/fillId="(\d+)"/)![1]);
    const fills = [...styles.match(/<fills[\s\S]*?<\/fills>/)![0].matchAll(/<fill>[\s\S]*?<\/fill>/g)].map((m) => m[0]);
    expect(fills[fillId]!.toLowerCase()).toContain('fff2b3');
  });

  it('writes school names that look like formulas as shared strings with no <f>', async () => {
    const names = ['=1+1', '@SUM(A1)', '-5', '+1'];
    const f = await files(one(names.map((n) => [{ style: 'data' as const, value: n }])));
    const xml = f['xl/worksheets/sheet1.xml']!;
    expect(xml).not.toContain('<f>');
    expect((xml.match(/t="s"/g) ?? []).length).toBe(4);
    const sst = f['xl/sharedStrings.xml']!;
    for (const n of names) expect(sst).toContain(n);
  });

  it('round-trips & < and \' through read-excel-file', async () => {
    const name = `Tom & Jerry's <School>`;
    const blob = await toXlsx(one([[{ style: 'data', value: name }]]));
    const { default: readXlsxFile } = await import('read-excel-file/node');
    const buf = Buffer.from(await blob.arrayBuffer());
    const sheets = (await readXlsxFile(buf)) as unknown as Array<{ data?: unknown[][] }> | unknown[][];
    const rows = Array.isArray(sheets) && (sheets[0] as { data?: unknown[][] })?.data
      ? (sheets[0] as { data: unknown[][] }).data
      : (sheets as unknown[][]);
    expect(rows[0]![0]).toBe(name);
  });

  it('keeps sheet names and order', async () => {
    const book: Workbook = {
      sheets: [
        { name: '1 Students', widths: [10], rows: [[{ style: 'title', value: 'a' }]] },
        { name: '4 Sparse areas', widths: [10], rows: [[{ style: 'title', value: 'b' }]] },
        { name: 'Compare', widths: [10], rows: [[{ style: 'note', value: 'c' }]] },
      ],
    };
    const f = await files(book);
    const names = [...f['xl/workbook.xml']!.matchAll(/<sheet [^>]*name="([^"]+)"/g)].map((m) => m[1]);
    expect(names).toEqual(['1 Students', '4 Sparse areas', 'Compare']);
  });
});
