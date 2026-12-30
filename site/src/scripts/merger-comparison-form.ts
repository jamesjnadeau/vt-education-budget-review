/**
 * Merger Comparisons, the boxes and the link. Pure: strings in, values out, no DOM.
 *
 * A link holds the group and, only where they differ from the starting values, the
 * boxes and the year. A bad value in a link never throws: it takes the starting value
 * and the page says so in one plain line.
 */
import { FOUNDATION_YEARS, type FoundationYear } from '@vt-budget/model';

import type { CombinerData } from './combiner-view.ts';
import type { MergerBoxes, MergerSources } from './merger-comparison.ts';

export interface MergerForm {
  group: number | null;
  suFactor: string;
  groupFactor: string;
  year: FoundationYear;
  statewideRate: string;
  supplementalYield: string;
}

export type MergerBoxId = 'merger-su-factor' | 'merger-group-factor' | 'merger-rate' | 'merger-yield';

const DEFAULT_YEAR: FoundationYear = 2034;

const BOXES: ReadonlyArray<{ field: keyof MergerBoxes; formField: 'suFactor' | 'groupFactor' | 'statewideRate' | 'supplementalYield'; id: MergerBoxId; label: string; param: string }> = [
  { field: 'suFactor', formField: 'suFactor', id: 'merger-su-factor', label: 'Spending multiplier if each supervisory union merges', param: 'su' },
  { field: 'groupFactor', formField: 'groupFactor', id: 'merger-group-factor', label: 'Spending multiplier if the whole group merges', param: 'all' },
  { field: 'statewideRate', formField: 'statewideRate', id: 'merger-rate', label: 'State tax rate to assume', param: 'rate' },
  { field: 'supplementalYield', formField: 'supplementalYield', id: 'merger-yield', label: 'Yield for extra spending', param: 'yield' },
];

export const GROUP_NOTE = 'This link asked for a group we don’t have. Pick one from the list.';
export const PART_NOTE = 'Part of this link could not be read, so we used the starting numbers there.';

/** A number above 0, with commas and a leading $ allowed; null otherwise. */
function positive(raw: string): number | null {
  const text = raw.trim().replace(/,/g, '').replace(/^\$/, '');
  if (text === '') return null;
  const n = Number(text);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * The address of the page for a study group, without the site's base path; null for a number the build has
 * no merger group for (6 and 16 are not committees).
 */
export function mergerComparisonHref(number: number, data: Pick<CombinerData, 'groupings'>): string | null {
  return data.groupings.some((g) => g.number === number) ? `/model/merger-comparisons/?group=${number}` : null;
}

/** Factors 1 and 1, year 2034, and the year's State rate and yield (blank when the build has none). */
export function startForm(sources: MergerSources): MergerForm {
  return {
    group: null,
    suFactor: '1',
    groupFactor: '1',
    year: DEFAULT_YEAR,
    statewideRate: sources.baseRate === null ? '' : String(sources.baseRate),
    supplementalYield: sources.yield === null ? '' : String(sources.yield),
  };
}

export function readBoxes(form: MergerForm): { ok: true; boxes: MergerBoxes } | { ok: false; problems: { box: MergerBoxId; text: string }[] } {
  const problems: { box: MergerBoxId; text: string }[] = [];
  const boxes = {} as MergerBoxes;
  for (const b of BOXES) {
    const n = positive(form[b.formField]);
    if (n === null) problems.push({ box: b.id, text: `Type a number above 0 in the “${b.label}” box.` });
    else boxes[b.field] = n;
  }
  return problems.length > 0 ? { ok: false, problems } : { ok: true, boxes };
}

/**
 * The boxes for drawing: null when a multiplier is bad (nothing can be drawn). A blank or bad State rate or
 * yield only turns the new-formula cells to dashes, so today's rules still show; those problems come back too.
 */
export function drawableBoxes(form: MergerForm): { boxes: MergerBoxes | null; problems: { box: MergerBoxId; text: string }[] } {
  const read = readBoxes(form);
  if (read.ok) return { boxes: read.boxes, problems: [] };
  const factorBad = read.problems.some((p) => p.box === 'merger-su-factor' || p.box === 'merger-group-factor');
  if (factorBad) return { boxes: null, problems: read.problems };
  return {
    boxes: {
      suFactor: positive(form.suFactor) as number,
      groupFactor: positive(form.groupFactor) as number,
      statewideRate: positive(form.statewideRate),
      supplementalYield: positive(form.supplementalYield),
    },
    problems: read.problems,
  };
}

/** `baseUrl` with the group, then only the boxes and year that differ from `start`. */
export function encodeLink(baseUrl: string, form: MergerForm, start: MergerForm): string {
  const parts: string[] = [];
  const add = (key: string, value: string): void => void parts.push(`${key}=${encodeURIComponent(value)}`);
  if (form.group !== null) add('group', String(form.group));
  for (const b of BOXES.slice(0, 2)) if (form[b.formField] !== start[b.formField]) add(b.param, form[b.formField]);
  if (form.year !== start.year) add('year', String(form.year));
  for (const b of BOXES.slice(2)) if (form[b.formField] !== start[b.formField]) add(b.param, form[b.formField]);
  return parts.length === 0 ? baseUrl : `${baseUrl}?${parts.join('&')}`;
}

/** The form a link asks for. `fields` is how many recognised parameters it carried and we could read. */
export function decodeLink(search: string, start: MergerForm, data: CombinerData): { form: MergerForm; notes: string[]; fields: number } {
  const params = new URLSearchParams(search);
  const form: MergerForm = { ...start };
  const notes: string[] = [];
  let fields = 0;
  let unreadable = false;

  const rawGroup = params.get('group');
  if (rawGroup !== null && rawGroup !== '') {
    const n = /^\d+$/.test(rawGroup) ? Number(rawGroup) : NaN;
    if (data.groupings.some((g) => g.number === n)) {
      form.group = n;
      fields++;
    } else notes.push(GROUP_NOTE);
  }

  for (const b of BOXES) {
    const raw = params.get(b.param);
    if (raw === null) continue;
    if (positive(raw) === null) unreadable = true;
    else {
      form[b.formField] = raw.trim();
      fields++;
    }
  }

  const rawYear = params.get('year');
  if (rawYear !== null) {
    const y = /^\d+$/.test(rawYear) ? Number(rawYear) : NaN;
    const year = FOUNDATION_YEARS.find((fy) => fy === y);
    if (year === undefined) unreadable = true;
    else {
      form.year = year;
      fields++;
    }
  }

  if (unreadable) notes.push(PART_NOTE);
  return { form, notes, fields };
}
