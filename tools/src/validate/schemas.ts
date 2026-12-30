import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import type { ErrorObject, Options } from 'ajv';
import type { Ajv2020 } from 'ajv/dist/2020.js';

import { PATHS } from '../paths.ts';

// ajv and ajv-formats are CommonJS with an `export =` shape, which cannot be
// default-imported from an ES module under verbatimModuleSyntax. createRequire
// loads them the way Node actually will at runtime, and the types come in
// separately as type-only imports.
const require = createRequire(import.meta.url);

type AjvConstructor = new (options?: Options) => Ajv2020;

const ajvModule = require('ajv/dist/2020.js') as { default?: AjvConstructor } & AjvConstructor;
const AjvCtor: AjvConstructor = ajvModule.default ?? ajvModule;

const formatsModule = require('ajv-formats') as {
  default?: (instance: Ajv2020) => void;
} & ((instance: Ajv2020) => void);
const addFormats = formatsModule.default ?? formatsModule;

export type SchemaName =
  | 'budget'
  | 'registry'
  | 'provenance'
  | 'collector'
  | 'parameters'
  | 'grouping'
  | 'adm'
  | 'adm-subgroups'
  | 'adm-subgroups-su'
  | 'edspend'
  | 'staff-fte'
  | 'idea-618'
  | 'weighting'
  | 'aoe-sparsity'
  | 'bea-deflator'
  | 'act84'
  | 'aoe-source'
  | 'small-sparse'
  | 'census-town'
  | 'births'
  | 'derived-municipality'
  | 'town-projections'
  | 'corrections'
  | 'group-sources'
  | 'act170-timeline'
  | 'econ-acs'
  | 'econ-decennial'
  | 'econ-income-brackets'
  | 'econ-pep'
  | 'econ-dol'
  | 'econ-zbp'
  | 'econ-zcta'
  | 'econ-sos'
  | 'village-to-town'
  | 'econ-tax-history'
  | 'school-closures';

const SCHEMA_IDS: Readonly<Record<SchemaName, string>> = {
  budget: 'urn:vt-budget:schema:budget:1.0',
  registry: 'urn:vt-budget:schema:registry:1.0',
  provenance: 'urn:vt-budget:schema:provenance:1.0',
  collector: 'urn:vt-budget:schema:collector:1.0',
  parameters: 'urn:vt-budget:schema:parameters:1.0',
  grouping: 'urn:vt-budget:schema:grouping:1.0',
  adm: 'urn:vt-budget:schema:adm:1.0',
  'adm-subgroups': 'urn:vt-budget:schema:adm-subgroups:1.0',
  'adm-subgroups-su': 'urn:vt-budget:schema:adm-subgroups-su:1.0',
  edspend: 'urn:vt-budget:schema:edspend:1.0',
  'staff-fte': 'urn:vt-budget:schema:staff-fte:1.0',
  'idea-618': 'urn:vt-budget:schema:idea-618:1.0',
  weighting: 'urn:vt-budget:schema:weighting:1.0',
  'aoe-sparsity': 'urn:vt-budget:schema:aoe-sparsity:1.0',
  'bea-deflator': 'urn:vt-budget:schema:bea-deflator:1.0',
  act84: 'urn:vt-budget:schema:act84:1.0',
  'aoe-source': 'urn:vt-budget:schema:aoe-source:1.0',
  'small-sparse': 'urn:vt-budget:schema:small-sparse:1.0',
  'census-town': 'urn:vt-budget:schema:census-town:1.0',
  births: 'urn:vt-budget:schema:births:1.0',
  'derived-municipality': 'urn:vt-budget:schema:derived-municipality:1.0',
  'town-projections': 'urn:vt-budget:schema:town-projections:1.0',
  corrections: 'urn:vt-budget:schema:corrections:1.0',
  'group-sources': 'urn:vt-budget:schema:group-sources:1.0',
  'act170-timeline': 'urn:vt-budget:schema:act170-timeline:1.0',
  'econ-acs': 'urn:vt-budget:schema:econ-acs:1.0',
  'econ-decennial': 'urn:vt-budget:schema:econ-decennial:1.0',
  'econ-income-brackets': 'urn:vt-budget:schema:econ-income-brackets:1.0',
  'econ-pep': 'urn:vt-budget:schema:econ-pep:1.0',
  'econ-dol': 'urn:vt-budget:schema:econ-dol:1.0',
  'econ-zbp': 'urn:vt-budget:schema:econ-zbp:1.0',
  'econ-zcta': 'urn:vt-budget:schema:econ-zcta:1.0',
  'econ-sos': 'urn:vt-budget:schema:econ-sos:1.0',
  'village-to-town': 'urn:vt-budget:schema:village-to-town:1.0',
  'econ-tax-history': 'urn:vt-budget:schema:econ-tax-history:1.0',
  'school-closures': 'urn:vt-budget:schema:school-closures:1.0',
};

export interface SchemaError {
  readonly path: string;
  readonly message: string;
}

let cached: Ajv2020 | null = null;

function ajv(): Ajv2020 {
  if (cached) return cached;

  const instance = new AjvCtor({
    allErrors: true,
    strict: false,
    // Defaults declared in the schemas document intent for a human reader.
    // Filling them in silently would let an omitted field masquerade as a
    // deliberate one, which is the opposite of what this repo is for.
    useDefaults: false,
  });
  addFormats(instance);

  for (const file of readdirSync(PATHS.schemas)) {
    if (!file.endsWith('.schema.json')) continue;
    instance.addSchema(JSON.parse(readFileSync(join(PATHS.schemas, file), 'utf8')));
  }

  cached = instance;
  return instance;
}

export function validateAgainst(schema: SchemaName, data: unknown): SchemaError[] {
  const validate = ajv().getSchema(SCHEMA_IDS[schema]);
  if (!validate) throw new Error(`Schema "${schema}" (${SCHEMA_IDS[schema]}) is not loaded.`);

  if (validate(data)) return [];

  return (validate.errors ?? []).map((e: ErrorObject) => ({
    path: e.instancePath || '/',
    message: `${e.message ?? 'is invalid'}${e.params && Object.keys(e.params).length > 0 ? ` (${JSON.stringify(e.params)})` : ''}`,
  }));
}
