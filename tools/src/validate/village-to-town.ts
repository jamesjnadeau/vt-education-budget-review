import type { RegistryEntity } from '../registry/types.ts';
import { normalizeCity } from '../econ/sos.ts';
import { checkRegistryRefs, type Finding } from './rules.ts';
import { validateAgainst } from './schemas.ts';

/**
 * Checks registry/village-to-town.yaml: its shape, that every town exists in the registry,
 * and that no village name (compared the way the importer compares them) goes to two towns.
 */
export function villageToTownFindings(
  data: unknown,
  file: string,
  registry: ReadonlyMap<string, RegistryEntity>,
): Finding[] {
  const findings: Finding[] = validateAgainst('village-to-town', data).map((e) => ({
    severity: 'error' as const,
    file,
    rule: 'schema',
    message: `${e.path}: ${e.message}`,
  }));
  if (findings.length > 0) return findings;

  findings.push(...checkRegistryRefs(data, file, registry));

  const villages = (data as { villages: { name: string; town: string }[] }).villages;
  const seen = new Map<string, { name: string; town: string }>();
  for (const v of villages) {
    const key = normalizeCity(v.name);
    const prior = seen.get(key);
    if (prior && prior.town !== v.town) {
      findings.push({
        severity: 'error',
        file,
        rule: 'village-duplicate',
        message: `"${v.name}" and "${prior.name}" are the same name once spelling is normalised, but go to ${v.town} and ${prior.town}. One village name must name one town.`,
      });
    }
    seen.set(key, v);
  }
  return findings;
}
