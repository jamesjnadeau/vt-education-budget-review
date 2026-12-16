import { describe, expect, it } from 'vitest';

import { documentName, documentTypeLabel, fyLabel, noLinkLabel } from './source-docs.ts';

describe('source-docs labels', () => {
  it('turns document types into plain words and never shows an underscore', () => {
    expect(documentTypeLabel('budget_book')).toBe('budget book');
    expect(documentTypeLabel('some_new_type')).toBe('some new type');
  });
  it('explains every missing link', () => {
    expect(noLinkLabel('email')).toMatch(/email/);
    expect(noLinkLabel('weird')).toMatch(/No web link recorded/);
  });
  it('formats fiscal years and names', () => {
    expect(fyLabel(2025)).toBe('FY25');
    expect(fyLabel(null)).toBe('');
    expect(documentName({ title: null, file: 'a.pdf' })).toBe('a.pdf');
    expect(documentName({ title: ' ', file: 'a.pdf' })).toBe('a.pdf');
    expect(documentName({ title: 'Budget', file: 'a.pdf' })).toBe('Budget');
  });
});
