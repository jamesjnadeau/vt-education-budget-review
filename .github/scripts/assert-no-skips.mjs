// Fail when any test in a vitest JSON report was skipped.
//
// Usage: node .github/scripts/assert-no-skips.mjs <report.json> [path-fragment]
//
// Why: several site tests read built pages from site/dist and skip themselves
// when it is missing. Skipped is not failed, so a missing or renamed page would
// pass CI. validate.yml runs the site tests a second time after the site is
// built and uses this to turn any skip into a failure.
import { readFileSync } from 'node:fs';

const [report, fragment = ''] = process.argv.slice(2);
if (!report) {
  console.error('usage: assert-no-skips.mjs <report.json> [path-fragment]');
  process.exit(2);
}

const data = JSON.parse(readFileSync(report, 'utf8'));
const skipped = [];
let ran = 0;
for (const file of data.testResults ?? []) {
  if (!file.name.includes(fragment)) continue;
  for (const t of file.assertionResults ?? []) {
    if (t.status === 'passed') ran += 1;
    else if (t.status === 'pending' || t.status === 'skipped' || t.status === 'todo') {
      skipped.push(`${file.name.slice(file.name.indexOf(fragment))}: ${t.fullName}`);
    }
  }
}

if (ran === 0) {
  console.error(`No passing tests matched "${fragment}" in ${report}; the report is empty or the filter is wrong.`);
  process.exit(1);
}
if (skipped.length > 0) {
  console.error(`${skipped.length} test(s) skipped after the site was built. Built-page tests must run here:`);
  for (const s of skipped.slice(0, 50)) console.error(`  - ${s}`);
  if (skipped.length > 50) console.error(`  ... and ${skipped.length - 50} more`);
  process.exit(1);
}
console.log(`${ran} tests ran under "${fragment}", none skipped.`);
