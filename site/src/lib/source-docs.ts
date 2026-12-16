/**
 * Plain-language labels and links for the "every source document" list on
 * /admin/coverage/. The data comes from tools/src/source-documents.ts.
 */

const TYPE_LABEL: Record<string, string> = {
  annual_report: 'annual report',
  budget_book: 'budget book',
  town_meeting_warning: 'town meeting warning',
  board_presentation: 'board presentation',
  spreadsheet: 'spreadsheet',
  aoe_report: 'Agency of Education report',
  tax_department_report: 'Tax Department report',
  statute: 'law text',
  other: 'other',
};

export function documentTypeLabel(type: string): string {
  return TYPE_LABEL[type] ?? type.replace(/_/g, ' ');
}

/** What to say where there is no web link, so a blank is never left unexplained. */
const NO_LINK_LABEL: Record<string, string> = {
  email: 'No web link: it was sent to us by email',
  in_person: 'No web link: it was handed to us in person',
  foia: 'No web link: it came from a public-records request',
};

export function noLinkLabel(method: string): string {
  return NO_LINK_LABEL[method] ?? 'No web link recorded';
}

/** "FY25" for 2025. */
export function fyLabel(year: number | null): string {
  return year == null ? '' : `FY${String(year).slice(2)}`;
}

/** The name shown for a document: its published title, or the file name when it has none. */
export function documentName(d: { title: string | null; file: string }): string {
  return d.title?.trim() ? d.title : d.file;
}
