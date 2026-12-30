/// <reference types="astro/client" />

// The model page hands data to its client script through two globals set on
// `window` in an `is:inline` script (JSON.parse'd there) and read in the
// processed module script. Declaring them here is what lets astro check
// typecheck that read site. Types mirror initModelTool's signature.
//
// This file is picked up by both `astro check` (tsconfig.astro.json's
// `src/**/*`) and the site composite `tsc --build` (tsconfig.json's
// `include: ["src/**/*.ts"]` also matches `.d.ts`). The two Window members
// below are intentionally optional, so this augmentation is purely additive
// and can't affect assignability elsewhere in the composite `.ts` program.
import type { DeflatorRecord } from '@vt-budget/model';

import type { CombinerData } from './scripts/combiner-view';
import type { RawParameterSet, ResolvedAdmData } from './scripts/model-tool';
import type { AoeCountsData } from './scripts/aoe-count-plans';
import type { StateDistrictTable } from './scripts/state-parts';

declare global {
  interface Window {
    __VT_PARAMETERS__?: RawParameterSet[];
    __VT_RESOLVED_ADM__?: ResolvedAdmData;
    // The combiner page's district, town and grouping data (combiner.json).
    __VT_COMBINER__?: CombinerData;
    // AOE's own FY2025/FY2026 poverty and English learner counts (aoe-counts.json).
    __VT_AOE_COUNTS__?: AoeCountsData | null;
    // The BEA price series the foundation compare card restates dollars with (deflator.json).
    __VT_DEFLATOR__?: DeflatorRecord | null;
    // The two school years a suggested small school's enrollment averages (small-sparse.json's
    // enrollment_school_years; the model pages; read through district-schools.ts schoolYearsOf).
    __VT_SCHOOL_YEARS__?: unknown;
    __VT_TOWN_PROJECTIONS__?: import('./scripts/student-projection.ts').TownProjections | null;
    // AOE's published FY2026 parts per district and what a load fills (the foundation report page; stateDistrictTable).
    __VT_STATE_DISTRICTS__?: StateDistrictTable;
    __VT_AIR_TABLE__?: import('./scripts/air-card.ts').AirTable;
    // The part of combiner.json the shared-town note reads (the foundation report page; townNoteData).
    __VT_TOWN_NOTE_DATA__?: CombinerData;
    // Where each year's density figure comes from (the foundation report page; combiner.json district_density_sources).
    __VT_DENSITY_SOURCES__?: CombinerData['district_density_sources'];
    // PostHog's queueing stub or full client; absent in dev, previews and when the script is blocked.
    // Only lib/track.ts calls it.
    posthog?: {
      capture: (
        event: string,
        properties?: Record<string, string | number | boolean>,
        options?: { transport?: 'sendBeacon' | 'XHR' | 'fetch' },
      ) => void;
    };
  }
}

export {};
