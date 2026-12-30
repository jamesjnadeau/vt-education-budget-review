/**
 * The worked example on /combiner/how-to/: one real merger study group (Act 170 Group 19)
 * combined two ways, with the figures /combiner/ shows for each on FY2026 data.
 *
 * The figures were read off the built /combiner/ page (2026-12-30, main at e295e85) with every
 * box left at its starting value. `combiner-how-to.real.test.ts` re-runs the engine on the
 * build's own data and fails when any figure here no longer matches, so the page cannot drift
 * from what the tool shows. When it fails, re-read the tool and update this file.
 */

export interface HowToTown {
  /** Registry slug, e.g. town/alburgh. */
  readonly slug: string;
  readonly name: string;
  /** "Rate today" as /combiner/ prints it (this page's own math for today). */
  readonly today: string;
  /** "Rate if combined" as /combiner/ prints it, per choice; null where the town is not in that choice. */
  readonly combined: { readonly a: string | null; readonly b: string | null };
}

export interface HowToChoice {
  readonly key: 'a' | 'b';
  readonly title: string;
  /** District slugs in the order the link lists them. */
  readonly districts: readonly string[];
  readonly districtNames: readonly string[];
  readonly towns: number;
  /** Pooled students: the State's long-term count, as step 3 prints it. */
  readonly students: string;
  /** Step 6: spending of the combined district, and per weighted student. */
  readonly spending: string;
  readonly perWeightedStudent: string;
  /** Step 7: where the Act 84 box starts, and whose cut that is. */
  readonly act84: string;
  readonly act84From: string;
  /** Step 9, 2034: the State would pay at least this, and the limit on spending above it. */
  readonly payment2034: string;
  readonly limit2034: string;
}

export const HOW_TO_YEAR = 2026;
export const HOW_TO_GROUP = 19;

export const HOW_TO_CHOICES: readonly HowToChoice[] = [
  {
    key: 'a',
    title: 'Choice A: the three island districts',
    districts: ['town/alburgh', 'town/south-hero', 'ud/champlain-islands-66'],
    districtNames: ['Alburgh', 'South Hero', 'Champlain Islands Unified Union School District #66'],
    towns: 5,
    students: '914',
    spending: '$23,259,338',
    perWeightedStudent: '$14,606',
    act84: '0.07',
    act84From: 'South Hero',
    payment2034: '$19,593,099',
    limit2034: '$1,419,959',
  },
  {
    key: 'b',
    title: 'Choice B: all of Group 19',
    districts: ['town/alburgh', 'town/south-hero', 'ud/champlain-islands-66', 'town/colchester', 'town/milton'],
    districtNames: ['Alburgh', 'South Hero', 'Champlain Islands Unified Union School District #66', 'Colchester', 'Milton'],
    towns: 7,
    students: '4,738',
    spending: '$109,069,079',
    perWeightedStudent: '$14,513',
    act84: '0.08',
    act84From: 'Colchester',
    payment2034: '$97,608,170',
    limit2034: '$7,360,662',
  },
];

export const HOW_TO_TOWNS: readonly HowToTown[] = [
  { slug: 'town/alburgh', name: 'Alburgh', today: '$1.7310', combined: { a: '$1.8420', b: '$1.8174' } },
  { slug: 'town/south-hero', name: 'South Hero', today: '$2.1839', combined: { a: '$2.0325', b: '$2.0053' } },
  { slug: 'town/grand-isle', name: 'Grand Isle', today: '$1.9138', combined: { a: '$1.8128', b: '$1.7886' } },
  { slug: 'town/isle-lamotte', name: 'Isle La Motte', today: '$1.9952', combined: { a: '$1.8899', b: '$1.8646' } },
  { slug: 'town/north-hero', name: 'North Hero', today: '$1.9789', combined: { a: '$1.8744', b: '$1.8493' } },
  { slug: 'town/colchester', name: 'Colchester', today: '$1.8634', combined: { a: null, b: '$1.8813' } },
  { slug: 'town/milton', name: 'Milton', today: '$1.2462', combined: { a: null, b: '$1.3088' } },
];

/** The what-if on choice A: spending factor 0.95 (5% less), two towns' rates as the Result step prints them. */
export const HOW_TO_WHAT_IF = {
  factor: '0.95',
  towns: [
    { slug: 'town/alburgh', name: 'Alburgh', rate: '$1.7456' },
    { slug: 'town/south-hero', name: 'South Hero', rate: '$1.9261' },
  ],
} as const;

/** A /combiner/ link that opens a choice on its Result step (share params `y` and `d`, as combiner-share.ts writes them). */
export function howToLink(base: string, choice: Pick<HowToChoice, 'districts'>): string {
  const d = choice.districts.map(encodeURIComponent).join('%2C');
  return `${base}/combiner/?y=${HOW_TO_YEAR}&d=${d}`;
}
