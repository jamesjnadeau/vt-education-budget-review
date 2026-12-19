import { describe, expect, it } from 'vitest';

import {
  CensusApiError,
  censusUrl,
  fetchCensusRaw,
  fetchCensusTable,
  parseCensusBody,
  rowGeoid,
} from './api.ts';

const KEY = 'k3y-that-must-never-leak';

const respond = (body: string, status = 200): typeof fetch =>
  (async () => new Response(body, { status })) as typeof fetch;

const JSON_BODY = JSON.stringify([
  ['NAME', 'P1_001N', 'state', 'county', 'county subdivision'],
  ['Plymouth town, Windsor County, Vermont', '641', '50', '027', '56050'],
]);

describe('fetchCensusTable', () => {
  it('returns null for an HTML body served with status 200 (a missing or rejected key)', async () => {
    const html = '<html><head><title>Invalid Key</title></head><body>Missing Key</body></html>';
    expect(await fetchCensusTable('2020/dec/dhc', ['P1_001N'], KEY, respond(html))).toBeNull();
  });

  it('returns header and rows for a JSON array body', async () => {
    const table = await fetchCensusTable('2020/dec/dhc', ['P1_001N'], KEY, respond(JSON_BODY));
    expect(table?.header).toEqual(['NAME', 'P1_001N', 'state', 'county', 'county subdivision']);
    expect(table?.rows).toHaveLength(1);
    expect(table?.rows[0]?.[1]).toBe('641');
  });

  it('throws on an HTML 404 too: only HTTP 200 HTML is the keyless page', async () => {
    const error = await fetchCensusTable(
      '2025/acs/acs5',
      ['B01003_001E'],
      KEY,
      respond('<!doctype html><title>HTTP Status 404 Not Found</title>', 404),
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CensusApiError);
    expect((error as CensusApiError).status).toBe(404);
  });

  it('throws, without the key in the message, on a non-200 answer that is not a keyless page', async () => {
    const error = await fetchCensusTable(
      '2025/acs/acs5',
      ['B01003_001E'],
      KEY,
      respond('error: unknown dataset', 404),
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CensusApiError);
    expect((error as CensusApiError).status).toBe(404);
    expect(String((error as Error).message)).not.toContain(KEY);
  });
});

describe('the request URL', () => {
  it('asks for every Vermont county subdivision in one request', () => {
    const url = censusUrl('2020/dec/dhc', ['P1_001N', 'H1_001N']);
    expect(url).toBe(
      'https://api.census.gov/data/2020/dec/dhc?get=NAME,P1_001N,H1_001N' +
        '&for=county%20subdivision:*&in=state:50',
    );
  });

  it('carries the key only when one is given, and fetchCensusRaw never reports it back', async () => {
    expect(censusUrl('2020/dec/dhc', ['P1_001N'], KEY)).toContain(`key=${KEY}`);
    const raw = await fetchCensusRaw('2020/dec/dhc', ['P1_001N'], KEY, respond(JSON_BODY));
    expect(raw.url).not.toContain(KEY);
    expect(raw.url).not.toContain('key=');
    expect(raw.text).toBe(JSON_BODY);
  });
});

describe('parseCensusBody and rowGeoid', () => {
  it('builds the GEOID from state, county and county subdivision', () => {
    const table = parseCensusBody(JSON_BODY);
    expect(table).not.toBeNull();
    if (table) expect(rowGeoid(table, table.rows[0] as string[])).toBe('5002756050');
  });

  it('is null for text that is not a JSON array', () => {
    expect(parseCensusBody('<html>')).toBeNull();
    expect(parseCensusBody('')).toBeNull();
  });
});
