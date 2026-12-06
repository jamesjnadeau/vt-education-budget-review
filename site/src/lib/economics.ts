/**
 * The economics publication (site/src/generated/economics.json) as the site
 * reads it. Read with import.meta.glob, like journey-data.ts: the file is build
 * output, so the typecheck and a fresh checkout's tests must not need it. With
 * no file the section counts as not published, which is the safe default: no
 * route, no link.
 */
import type { EconomicsPublication } from '../../../tools/src/economics-data.ts';

export type { CasePage, MeasurePage, EconomicsPublication, SourceRef, MethodFacts } from '../../../tools/src/economics-data.ts';

const files = import.meta.glob<{ default: unknown }>('../generated/economics.json', { eager: true });

const NOT_PUBLISHED: EconomicsPublication = {
  published: false,
  gate: { needed: 3, approved: 0, incomplete: [] },
  cases: [],
  recent_closures: [],
  sources: [],
  method: null,
};

export const economics: EconomicsPublication = (Object.values(files)[0]?.default as EconomicsPublication | undefined) ?? NOT_PUBLISHED;

/** True only when the launch gate is met. Navigation and routes both read this. */
export const economicsPublished: boolean = economics.published === true;
