import { describe, expect, it } from 'vitest';

import { PROPERTY_YIELD_KEY, yearYield, yieldStartNote, type RawParameterSet } from './model-tool.ts';

describe('the foundation card’s starting yield', () => {
  const fy = (year: number, value: number | null, verified = true): RawParameterSet => ({
    fiscal_year: year,
    status: 'draft',
    note: null,
    file: `model/parameters/fy${year}.yaml`,
    parameters: [
      {
        key: PROPERTY_YIELD_KEY,
        value,
        unit: 'usd_per_pupil',
        description: 'the property yield',
        citation: { statute: 'x', session_law: null, source_url: null, quote: null, verified, verified_date: verified ? '2026-01-01' : null, verified_by: verified ? 'x' : null },
        applies_to: null,
        range: null,
        contingent: false,
        is_law: true,
        structural_note: null,
      },
    ],
  });

  it('is the year’s checked yield', () => {
    expect(yearYield({ kind: 'live', year: 2027, adjusted: false }, [fy(2027, 9401)])).toBe(9401);
  });
  it('is nothing for a forecast (null), an unchecked figure, a figure of 0 or less, or a missing year', () => {
    expect(yearYield({ kind: 'live', year: 2028, adjusted: false }, [fy(2028, null)])).toBeNull();
    expect(yearYield({ kind: 'live', year: 2027, adjusted: false }, [fy(2027, 9401, false)])).toBeNull();
    expect(yearYield({ kind: 'live', year: 2027, adjusted: false }, [fy(2027, 0)])).toBeNull();
    expect(yearYield({ kind: 'live', year: 2029, adjusted: false }, [fy(2027, 9401)])).toBeNull();
  });
  it('says it is a what-if the reader can change', () => {
    expect(yieldStartNote(9401)).toBe(
      'Starts at this year’s property yield, $9,401. The State has not set a yield for extra spending under the new formula, so this is a what-if. You can change it.',
    );
  });
});
