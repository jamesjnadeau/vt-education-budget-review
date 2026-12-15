export const PLACEHOLDER_ORIGIN: string;
export function normalizeSiteUrl(raw: string | null | undefined): string | null;
export function realOrigin(site: string | URL | null | undefined): string | null;
export interface Indexing {
  index: boolean;
  canonicalPath: string;
  sitemap: boolean;
}
export function indexingFor(pathname: string, defaultYear?: number): Indexing;
