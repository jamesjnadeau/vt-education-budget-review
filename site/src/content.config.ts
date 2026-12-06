import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';
import { isPlainDate } from './lib/tracker.ts';

const explanations = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/explanations' }),
  schema: z.object({
    title: z.string(),
    subtitle: z.string(),
    description: z.string(),
    pubDate: z.coerce.date(),
    order: z.number().int().positive(),
  }),
});

// One file per published merger-study group; see docs/trackers.md. The body's structure is
// checked by site/src/lib/tracker.ts, not by this schema.
const trackers = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/trackers' }),
  // A bare date only: an empty value or a timestamp would show the wrong day on the page.
  schema: z
    .object({
      group: z.number().int().positive(),
      last_updated: z.date().refine(isPlainDate, 'last_updated must be a date like 2026-12-06'),
    })
    .strict(),
});

export const collections = { explanations, trackers };
