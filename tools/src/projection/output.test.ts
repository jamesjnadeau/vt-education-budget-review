import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';

import { PATHS } from '../paths.ts';
import { validateAgainst } from '../validate/schemas.ts';
import { INPUT_FILES, loadProjectionInputs, type GradeGroup, type ProjectionInputs } from './inputs.ts';
import { buildTownProjections, type TownProjections } from './output.ts';

const inputs = loadProjectionInputs();
const built = buildTownProjections(inputs);
const DIR = join(PATHS.derived, 'town-projections');
const body = readFileSync(join(DIR, 'vt-town-projections.yaml'), 'utf8');

describe('buildTownProjections', () => {
  it('puts every calculator town in exactly one unit or in not_projected', () => {
    const listed = [...built.units.flatMap((u) => u.towns), ...built.not_projected.map((x) => x.town)].sort();
    expect(listed).toEqual([...inputs.unitTowns.values()].flat().sort());
    expect(new Set(listed).size).toBe(listed.length);
    expect(built.units).toHaveLength(248);
  });

  it('gives growth from FY2026, not from the FY2028 start', () => {
    const burlington = built.units.find((u) => u.unit === 'burlington');
    expect(burlington?.growth[2034]?.mid).toBe(0.8784);
    const students = built.units.reduce((n, u) => n + u.fy2026 * (u.growth[2034]?.mid as number), 0);
    expect(Math.abs(students - 71351)).toBeLessThan(5);
  });

  it('publishes the prekindergarten test beside the others', () => {
    expect(built.prekindergarten_test).toEqual({ from: 2024, to: 2026, units: 157, none: 16.15, held_share: 14.3 });
  });

  it('orders the birth cases, low to high', () => {
    for (const u of built.units) {
      for (const g of Object.values(u.growth)) {
        expect(g.low_births, u.unit).toBeLessThanOrEqual(g.mid);
        expect(g.high_births, u.unit).toBeGreaterThanOrEqual(g.mid);
      }
    }
  });

  it('stops and names a town the FY2028 file has and the FY2026 file does not', () => {
    const fy2026 = new Map(inputs.calculators.get(2026) as ReadonlyMap<string, readonly GradeGroup[]>);
    fy2026.delete('stowe');
    const changed: ProjectionInputs = { ...inputs, calculators: new Map([[2026, fy2026], [2028, inputs.calculators.get(2028) as typeof fy2026]]) };
    expect(() => buildTownProjections(changed)).toThrow(/stowe/);
  });
});

describe('the committed file', () => {
  it('fits its schema', () => expect(validateAgainst('town-projections', parseYaml(body))).toEqual([]));

  it('is what the code gives today; if not, run npm run project:towns', () => {
    expect(parseYaml(body) as TownProjections).toEqual(parseYaml(stringifyYaml(built)));
  });

  it('pins every input it read, and itself', () => {
    const sha = (text: Buffer | string): string => createHash('sha256').update(text).digest('hex');
    const { derivation } = parseYaml(readFileSync(join(DIR, 'provenance.yaml'), 'utf8')) as {
      derivation: { output_sha256: string; inputs: Array<{ pin: string }> };
    };
    expect(derivation.output_sha256).toBe(sha(body));
    expect(derivation.inputs.map((i) => i.pin).sort()).toEqual(Object.values(INPUT_FILES).map((f) => sha(readFileSync(f))).sort());
  });
});
