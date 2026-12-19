import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Parameter, ParameterSet } from '@vt-budget/model';
import { describe, expect, it } from 'vitest';

import { excessSpendingCopy, excessSpendingLabeller, thresholdPercent, type CopyTarget } from './excess-spending-copy.ts';

/**
 * The wizard's excess spending boxes switch to Act 169 wording for FY2028 and
 * after, and back to the built markup, byte for byte, for FY2027 and earlier.
 * The targets start from the real markup in ModelWizardPage.astro.
 */
const COMPONENT = join(dirname(fileURLToPath(import.meta.url)), '..', 'components', 'ModelWizardPage.astro');
const src = readFileSync(COMPONENT, 'utf8');

function inner(pattern: RegExp): string {
  const m = pattern.exec(src);
  if (!m?.[1]) throw new Error(`not found in ModelWizardPage.astro: ${pattern}`);
  return m[1];
}

const BUILT_AVERAGE_LABEL = inner(/<label for="statewide-avg">([\s\S]*?)<\/label>/);
const BUILT_AVERAGE_HELP = inner(/<input id="statewide-avg"[^>]*\/>\s*<p class="field-help">([\s\S]*?)<\/p>/);
const BUILT_BOND_LABEL = inner(/<label for="bond-exclusion">([\s\S]*?)<\/label>/);

function threshold(value: number, verified = true): Parameter {
  return {
    key: 'tax.excess_spending_threshold_ratio',
    value,
    unit: 'ratio',
    description: 'threshold',
    citation: {
      statute: 'SYNTHETIC TEST FIXTURE',
      session_law: null,
      source_url: null,
      quote: null,
      verified,
      verified_date: verified ? '2000-01-01' : null,
      verified_by: verified ? 'test' : null,
    },
    applies_to: null,
    range: null,
    contingent: false,
    is_law: true,
    structural_note: null,
  } as Parameter;
}

function set(fiscal_year: number, ratio: Parameter | null): ParameterSet {
  const parameters = new Map<string, Parameter>(ratio ? [[ratio.key, ratio]] : []);
  return { fiscal_year, status: 'draft', note: null, parameters, inputs: new Map() };
}

function targets() {
  const averageLabel: CopyTarget = { innerHTML: BUILT_AVERAGE_LABEL };
  const averageHelp: CopyTarget = { innerHTML: BUILT_AVERAGE_HELP };
  const bondLabel: CopyTarget = { innerHTML: BUILT_BOND_LABEL };
  return { averageLabel, averageHelp, bondLabel };
}

describe('the built markup (FY2027 and earlier wording)', () => {
  it('still names 118%, the statewide average and July 1, 2024', () => {
    expect(BUILT_AVERAGE_LABEL).toBe('Statewide average spending per student (set by the Secretary of Education)');
    expect(BUILT_AVERAGE_HELP).toContain('118%');
    expect(BUILT_AVERAGE_HELP).toContain('increased by inflation');
    expect(BUILT_BOND_LABEL).toBe('Principal &amp; interest on bonds approved before July 1, 2024 ($)');
  });
});

describe('excessSpendingCopy', () => {
  it('keeps the built markup for FY2025-FY2027 and a page with no year', () => {
    for (const year of [2025, 2026, 2027, Number.NaN]) expect(excessSpendingCopy(set(year, threshold(1.18)))).toBeNull();
  });

  it('FY2028 names July 1, 2026, the excess spending base and the year’s percent', () => {
    const copy = excessSpendingCopy(set(2028, threshold(1.155)));
    expect(copy?.bondLabel).toBe('Principal &amp; interest on bonds approved before July 1, 2026 ($)');
    expect(copy?.averageLabel).toBe('Excess spending base per student (set by the Secretary of Education)');
    expect(copy?.averageHelp).toContain('above 115.5% of this base counts as <em>excess spending</em>');
    expect(copy?.averageHelp).toContain('Act 169 of 2026');
    expect(copy?.averageHelp).toContain('fiscal year 2025');
    expect(copy?.averageHelp).not.toContain('118%');
  });

  it('reads the percent from the parameter, not a fixed number', () => {
    expect(excessSpendingCopy(set(2031, threshold(1.13)))?.averageHelp).toContain('above 113% of this base');
    expect(excessSpendingCopy(set(2032, threshold(1.125)))?.averageHelp).toContain('above 112.5% of this base');
  });

  it('words the help without a number when the threshold is missing or not verified', () => {
    expect(thresholdPercent(set(2028, threshold(1.155, false)))).toBeNull();
    for (const s of [set(2028, null), set(2028, threshold(1.155, false))]) {
      const help = excessSpendingCopy(s)?.averageHelp ?? '';
      expect(help).toContain('above the <em>excess spending threshold</em> (a set percent of this base)');
      expect(help).not.toMatch(/\d%/);
    }
  });
});

describe('excessSpendingLabeller', () => {
  it('does not touch the markup for FY2027', () => {
    const t = targets();
    let writes = 0;
    const watched = Object.fromEntries(
      Object.entries(t).map(([k, v]) => [
        k,
        {
          get innerHTML() {
            return v.innerHTML;
          },
          set innerHTML(x: string) {
            writes += 1;
            v.innerHTML = x;
          },
        },
      ]),
    ) as ReturnType<typeof targets>;
    excessSpendingLabeller(watched)(excessSpendingCopy(set(2027, threshold(1.18))));
    expect(writes).toBe(0);
  });

  it('switching FY2027 -> FY2028 -> FY2027 -> FY2028 shows the right text each time', () => {
    const t = targets();
    const show = excessSpendingLabeller(t);
    const fy2028 = excessSpendingCopy(set(2028, threshold(1.155)));

    show(fy2028);
    expect(t.bondLabel.innerHTML).toContain('July 1, 2026');
    expect(t.averageLabel.innerHTML).toContain('Excess spending base');
    expect(t.averageHelp.innerHTML).toContain('115.5%');

    show(excessSpendingCopy(set(2027, threshold(1.18))));
    expect(t.averageLabel.innerHTML).toBe(BUILT_AVERAGE_LABEL);
    expect(t.averageHelp.innerHTML).toBe(BUILT_AVERAGE_HELP);
    expect(t.bondLabel.innerHTML).toBe(BUILT_BOND_LABEL);

    show(fy2028);
    expect(t.bondLabel.innerHTML).toContain('July 1, 2026');

    // The example set is FY2027 too, so it shows the built markup.
    show(null);
    expect(t.bondLabel.innerHTML).toBe(BUILT_BOND_LABEL);
  });

  it('skips a target the page does not have', () => {
    const t = { ...targets(), averageHelp: null };
    const show = excessSpendingLabeller(t);
    show(excessSpendingCopy(set(2028, threshold(1.155))));
    expect(t.bondLabel.innerHTML).toContain('July 1, 2026');
    show(null);
    expect(t.bondLabel.innerHTML).toBe(BUILT_BOND_LABEL);
  });
});
