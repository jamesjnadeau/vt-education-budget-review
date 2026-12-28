/**
 * Child process for the timeline update job's vermont.gov evidence check. It uses the same fetcher as
 * `npm run vt:fetch` (tools/src/fetch/vermont.ts), saves into the folder the parent gives it, and prints
 * one JSON line: `{ status, finalUrl }`, or `{ error }` (exit 1). Run as a separate process so the parent
 * can kill it at its deadline.
 *
 *   node --import tsx tools/src/timeline-update/vt-check-child.ts <url> <dir>
 */
import { lookup } from 'node:dns/promises';

import { fetchToFolder, isVermontGovUrl } from '../fetch/vermont.ts';
import { resolvesPublic } from '../trackers/fetch-ok.ts';

const [url, dir] = process.argv.slice(2);
if (!url || !dir) {
  console.log(JSON.stringify({ error: 'usage: vt-check-child <url> <dir>' }));
  process.exit(1);
}
// The fetcher module itself does not refuse other hosts (the vt:fetch command does), so check here.
if (!isVermontGovUrl(url)) {
  console.log(JSON.stringify({ error: `refused: ${url} is not a vermont.gov address` }));
  process.exit(1);
}
// The address lookup happens here, inside the parent's deadline, so a slow lookup can be killed too.
if (!(await resolvesPublic(new URL(url).hostname, lookup))) {
  console.log(JSON.stringify({ error: `refused: ${url} does not resolve to public addresses` }));
  process.exit(1);
}
try {
  const r = await fetchToFolder(url, dir);
  console.log(JSON.stringify({ status: r.status, finalUrl: r.finalUrl }));
} catch (error) {
  console.log(JSON.stringify({ error: (error as Error).message }));
  process.exit(1);
}
