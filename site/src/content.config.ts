import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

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
  schema: z.object({
    group: z.number().int().positive(),
    last_updated: z.coerce.date(),
  }),
});

export const collections = { explanations, trackers };
