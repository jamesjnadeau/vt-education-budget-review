import { describe, expect, it } from 'vitest';

import { indexingFor } from './indexing.mjs';

describe('the report pages are not for search engines', () => {
  it('marks both report pages noindex and keeps them out of the sitemap', () => {
    for (const path of ['/combiner/report/', '/model/foundation/report/', '/combiner/report']) {
      const want = path.endsWith('/') ? path : `${path}/`;
      expect(indexingFor(path)).toEqual({ index: false, canonicalPath: want, sitemap: false });
    }
  });

  it('leaves the wizard pages indexed', () => {
    expect(indexingFor('/combiner/')).toEqual({ index: true, canonicalPath: '/combiner/', sitemap: true });
    expect(indexingFor('/model/foundation/')).toEqual({ index: true, canonicalPath: '/model/foundation/', sitemap: true });
  });
});
