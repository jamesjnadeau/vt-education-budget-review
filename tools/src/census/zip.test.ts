import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { listZip, readZipEntry } from './zip.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const zip = readFileSync(join(here, 'fixtures', 'mini-zbp.zip'));

describe('zip reader', () => {
  it('lists the entries', () => {
    expect(listZip(zip).map((e) => e.name)).toEqual(['zbp94totals.txt', 'notes/readme.txt']);
  });

  it('inflates an entry byte for byte', () => {
    const entry = listZip(zip)[0]!;
    const text = readZipEntry(zip, entry).toString('utf8');
    expect(text.startsWith('"zip","name","empflag","emp","qp1","ap","est"\r\n"05056","Plymouth, VT"')).toBe(true);
    expect(text.length).toBe(entry.uncompressedSize);
  });

  it('refuses bytes that are not a zip', () => {
    expect(() => listZip(Buffer.from('<html>Missing Key</html>'))).toThrow(/not a zip/i);
  });
});
