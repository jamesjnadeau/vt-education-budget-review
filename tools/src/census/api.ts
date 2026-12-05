/**
 * Census data API: one request, one table, every Vermont county subdivision.
 *
 * Shared by the decennial and ACS importers. Two rules live here so neither
 * importer has to remember them:
 *
 *  1. THE KEY NEVER LEAVES THIS MODULE. A URL that is stored, logged or put in
 *     an error message is built without it. `censusUrl(dataset, vars)` has no
 *     key; `censusUrl(dataset, vars, key)` is for the request alone and is
 *     never returned to a caller.
 *
 *  2. A KEYLESS OR REJECTED REQUEST ANSWERS HTTP 200 WITH AN HTML PAGE. The
 *     status proves nothing, so the body is read: if it is not a JSON array the
 *     answer is `null` ("no table"), exactly as `census-import.ts` treats it.
 *     Any other non-200 (404 for an unpublished vintage, 400 for an unknown
 *     variable) is a real error and throws.
 */

export interface CensusRows {
  readonly header: string[];
  readonly rows: string[][];
}

export const CENSUS_API_BASE = 'https://api.census.gov/data';

export class CensusApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'CensusApiError';
  }
}

/**
 * `dataset` is the path under /data, e.g. `2020/dec/dhc` or `2023/acs/acs5`.
 * `in=state:50` alone returns every Vermont county subdivision; no county needed.
 */
export function censusUrl(dataset: string, variables: readonly string[], key?: string): string {
  const base =
    `${CENSUS_API_BASE}/${dataset}?get=${['NAME', ...variables].join(',')}` +
    `&for=county%20subdivision:*&in=state:50`;
  return key ? `${base}&key=${key}` : base;
}

/** The body as a table, or null when it is not a JSON array (the keyless HTML page). */
export function parseCensusBody(text: string): CensusRows | null {
  if (!text.trimStart().startsWith('[')) return null;
  const parsed = JSON.parse(text) as unknown;
  if (!Array.isArray(parsed) || parsed.length === 0) return null;
  const [header, ...rows] = parsed as string[][];
  return { header: header as string[], rows };
}

/** state + county + county subdivision, the 10-digit GEOID. */
export function rowGeoid(table: CensusRows, row: readonly string[]): string {
  const at = (name: string): number => {
    const i = table.header.indexOf(name);
    if (i < 0) throw new Error(`Census table has no "${name}" column.`);
    return i;
  };
  return `${row[at('state')]}${row[at('county')]}${row[at('county subdivision')]}`;
}

export interface RawCensusResponse {
  /** The request URL with no key in it. This is what provenance records. */
  readonly url: string;
  readonly status: number;
  /** The response body byte for byte, as text. This is what intake holds. */
  readonly text: string;
}

function scrub(message: string, key: string): string {
  return key ? message.split(key).join('REDACTED') : message;
}

/** The raw response, for hashing into intake/. Never reports the key. */
export async function fetchCensusRaw(
  dataset: string,
  variables: readonly string[],
  key: string,
  fetchImpl: typeof fetch = fetch,
): Promise<RawCensusResponse> {
  const url = censusUrl(dataset, variables);
  let response: Response;
  try {
    response = await fetchImpl(censusUrl(dataset, variables, key));
  } catch (error) {
    throw new Error(
      scrub(`Request to ${url} failed: ${error instanceof Error ? error.message : String(error)}`, key),
    );
  }
  const text = await response.text();
  // Only HTTP 200 can be the keyless page. Any other status is a real answer
  // (404 for an unpublished vintage, 400 for an unknown variable), HTML or not.
  if (response.status !== 200) {
    throw new CensusApiError(
      scrub(`${url} returned HTTP ${response.status}: ${text.slice(0, 120).replace(/\s+/g, ' ')}`, key),
      response.status,
    );
  }
  return { url, status: response.status, text };
}

/**
 * Fetch a table. `null` means the API answered with an HTML page (no key, or a
 * rejected one) and nothing should be written down as retrieved.
 */
export async function fetchCensusTable(
  dataset: string,
  variables: readonly string[],
  key: string,
  fetchImpl: typeof fetch = fetch,
): Promise<CensusRows | null> {
  const raw = await fetchCensusRaw(dataset, variables, key, fetchImpl);
  return parseCensusBody(raw.text);
}
