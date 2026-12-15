import type { APIRoute } from 'astro';
import rules from '../lib/robots-rules.txt?raw';
import { realOrigin } from '../lib/indexing.mjs';
import { robotsTxt } from '../lib/seo.ts';

// The rules live in src/lib/robots-rules.txt (they used to be public/robots.txt) so the
// Sitemap line can follow SITE_URL. Production gets the sitemap address; previews do not.
export const GET: APIRoute = ({ site }) =>
  new Response(robotsTxt(rules, realOrigin(site)), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
