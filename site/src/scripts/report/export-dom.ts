/**
 * The DOM end of the two export buttons: start a CSV download, open the report
 * in a new tab. Written over small structural types so a node test can pass
 * fakes (vitest here has no DOM); the pages pass `URL`, `document`, `window`.
 */

/** The buttons' words, and what the status line says when there is no result to save. */
export const ACTION_WORDS = {
  report: 'Open printable report',
  csv: 'Download CSV',
  help: 'The report opens in a new tab, ready to print or save as a PDF. The CSV file opens in a spreadsheet, like Excel or Google Sheets.',
  noResult: 'Fill in the steps first. There is nothing to save yet.',
} as const;

export interface DownloadDeps {
  createUrl(b: Blob): string;
  revokeUrl(u: string): void;
  doc: {
    createElement(tag: 'a'): { href: string; download: string; click(): void; remove(): void };
    body: { append(n: unknown): void };
  };
}

/** Save `text` as a CSV file named `fileName`. */
export function downloadCsv(text: string, fileName: string, deps: DownloadDeps): void {
  downloadBlob(new Blob([text], { type: 'text/csv;charset=utf-8' }), fileName, deps);
}

/** Save `blob` as a file named `fileName`: a hidden link clicked once, then the URL let go. */
export function downloadBlob(blob: Blob, fileName: string, deps: DownloadDeps): void {
  const url = deps.createUrl(blob);
  const link = deps.doc.createElement('a');
  link.href = url;
  link.download = fileName;
  deps.doc.body.append(link);
  link.click();
  link.remove();
  deps.revokeUrl(url);
}

/** The browser's own download pieces, for `downloadCsv`. */
export function browserDownload(): DownloadDeps {
  return {
    createUrl: (b) => URL.createObjectURL(b),
    // Let the click start the download before the URL goes.
    revokeUrl: (u) => setTimeout(() => URL.revokeObjectURL(u), 1000),
    doc: document,
  };
}

/** Open the report in a new tab, with no way back to this page's window. */
export function openReport(url: string, win: { open(url: string, target: string, features: string): unknown }): void {
  win.open(url, '_blank', 'noopener');
}

/** The report page's URL beside a wizard page: `/combiner/` gives `/combiner/report/`. */
export function reportBase(origin: string, pathname: string): string {
  return `${origin}${pathname.replace(/\/?$/, '/')}report/`;
}
