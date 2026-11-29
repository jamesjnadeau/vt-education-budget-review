// @ts-check
import { defineConfig } from 'astro/config';
import { satteri } from '@astrojs/markdown-satteri';
import { glossaryIdsPlugin } from './src/lib/glossary-ids-plugin.mjs';

// SITE_URL is set by netlify.toml for production builds. Locally it is undefined, which
// is fine -- Astro only needs it to emit absolute URLs in sitemaps/canonicals.
const site = process.env.SITE_URL ?? 'https://example.invalid';

export default defineConfig({
  site,
  output: 'static',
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
