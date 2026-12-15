import { describe, expect, it } from 'vitest';
import { PLACEHOLDER_ORIGIN, indexingFor, normalizeSiteUrl, realOrigin } from './indexing.mjs';
import { DEFAULT_YEAR as FROM_MJS } from './years-default.mjs';
import { DEFAULT_YEAR } from './years.ts';

describe('indexingFor', () => {
  it('keeps the default year as its own canonical and lists it', () => {
    expect(indexingFor('/my/2026/town/addison/')).toEqual({
      index: true,
      canonicalPath: '/my/2026/town/addison/',
      sitemap: true,
    });
  });

  it('points other years at the default-year page and leaves them out of the sitemap', () => {
    expect(indexingFor('/my/2024/town/addison/')).toEqual({
      index: true,
      canonicalPath: '/my/2026/town/addison/',
      sitemap: false,
    });
    expect(indexingFor('/my/2024/grouping/12/')).toEqual({
      index: true,
      canonicalPath: '/my/2026/grouping/12/',
      sitemap: false,
    });
  });

  it('copes with a pathname that has no trailing slash', () => {
    expect(indexingFor('/my/2024/town/addison')).toEqual({
      index: true,
      canonicalPath: '/my/2026/town/addison/',
      sitemap: false,
    });
  });

  it('marks the year-less stubs noindex and points them at the default year', () => {
    for (const kind of ['town', 'district', 'union', 'grouping']) {
      expect(indexingFor(`/my/${kind}/x/`)).toEqual({
        index: false,
        canonicalPath: `/my/2026/${kind}/x/`,
        sitemap: false,
      });
    }
  });

  it('marks the contact stubs noindex and points them at who-made-this', () => {
    expect(indexingFor('/contact/')).toEqual({ index: false, canonicalPath: '/who-made-this/', sitemap: false });
    expect(indexingFor('/contact/thanks/')).toEqual({
      index: false,
      canonicalPath: '/who-made-this/thanks/',
      sitemap: false,
    });
  });

  it('marks the thank-you pages noindex and not in the sitemap', () => {
    for (const p of ['/who-made-this/thanks/', '/contribute/thanks/']) {
      expect(indexingFor(p)).toEqual({ index: false, canonicalPath: p, sitemap: false });
    }
  });

  it('leaves everything else self-canonical and listed', () => {
    for (const p of ['/my/', '/faq/', '/su/addison-central/', '/admin/coverage/']) {
      expect(indexingFor(p)).toEqual({ index: true, canonicalPath: p, sitemap: true });
    }
  });

  it('takes the default year as an argument', () => {
    expect(indexingFor('/my/2026/town/addison/', 2027).canonicalPath).toBe('/my/2027/town/addison/');
  });
});

describe('normalizeSiteUrl', () => {
  it('strips spaces and trailing slashes', () => {
    expect(normalizeSiteUrl('https://x.org/')).toBe('https://x.org');
    expect(normalizeSiteUrl('  https://x.org// ')).toBe('https://x.org');
  });

  it('returns null for nothing', () => {
    expect(normalizeSiteUrl('')).toBeNull();
    expect(normalizeSiteUrl('  ')).toBeNull();
    expect(normalizeSiteUrl(undefined)).toBeNull();
  });
});

describe('realOrigin', () => {
  it('is null for the placeholder host and for nothing', () => {
    expect(realOrigin(PLACEHOLDER_ORIGIN)).toBeNull();
    expect(realOrigin(undefined)).toBeNull();
  });

  it('gives the origin of a real address, without a trailing slash', () => {
    expect(realOrigin(new URL('https://www.vermont-school-budgets.org/'))).toBe('https://www.vermont-school-budgets.org');
    expect(realOrigin('https://www.vermont-school-budgets.org/')).toBe('https://www.vermont-school-budgets.org');
  });
});

describe('DEFAULT_YEAR', () => {
  it('is the same value for the site and for the config', () => {
    expect(DEFAULT_YEAR).toBe(FROM_MJS);
  });
});
