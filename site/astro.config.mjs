// @ts-check
import { defineConfig } from 'astro/config';
import { satteri } from '@astrojs/markdown-satteri';
import sitemap from '@astrojs/sitemap';
import { glossaryIdsPlugin } from './src/lib/glossary-ids-plugin.mjs';
import { PLACEHOLDER_ORIGIN, indexingFor, normalizeSiteUrl } from './src/lib/indexing.mjs';

// SITE_URL is set by netlify.toml for production builds. Locally it is undefined, which
// is fine -- Astro only needs it to emit absolute URLs in sitemaps/canonicals.
const realSite = normalizeSiteUrl(process.env.SITE_URL);
const site = realSite ?? PLACEHOLDER_ORIGIN;

export default defineConfig({
  site,
  output: 'static',
  // The sitemap only makes sense with a real address, so previews and local builds skip it.
  integrations: realSite
    ? [sitemap({ filter: (page) => indexingFor(new URL(page).pathname).sitemap })]
    : [],
  redirects: {
    '/contact/': '/who-made-this/',
    '/contact/thanks/': '/who-made-this/thanks/',
  },
  trailingSlash: 'always',
  build: {
    format: 'directory',
  },
  markdown: {
    processor: satteri({ hastPlugins: [glossaryIdsPlugin] }),
  },
  devToolbar: {
    enabled: false,
  },
});
