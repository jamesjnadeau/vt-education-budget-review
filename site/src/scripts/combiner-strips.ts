/**
 * The combiner's formula strips (steps 3 to 8), its town tabs and its town
 * picker, as data and markup strings. Pure: no DOM; `combiner-tool.ts` swaps
 * the markup in and draws the rows with the wizard's own `renderMath`.
 *
 * Which tree a strip reads (the design's "Per-town rows"):
 *   - Steps 3 to 5 and 7 are the same for every town: the pooled membership
 *     totals, the pooled spending, and the first town's rate tree (everything
 *     tagged `state_figure` is built before a town is touched).
 *   - Steps 6 (spending) and 8 (result) show one town at a time, from that
 *     town's own tree: passing several towns' roots would repeat the shared rows.
 *     The tab says which town. With no town to show, the spending strip keeps
 *     its town-free rows and the result strip says why.
 *   - Step 9 (`compare`) is drawn with the foundation card (its roots are the
 *     card's), so it has tabs here but no strip.
 *
 * A town gets a tab only while it is ticked and can be worked out: a town taxed
 * by more than one district when one of them is not in the pool, or with no
 * common level of appraisal, is listed in the picker with the engine's reason
 * and is never a tab. A town every serving district joins has a pooled tree
 * (Q30) and is a tab like any other.
 */

import { formatValue, type CalcNode, type CombinerResult, type MembershipResult, type StepKey } from '@vt-budget/model';

import { COMBINER_STEP_SET } from './combiner-steps.ts';
import { nameOf, plainText, type CombinerData, type CombinerPlan } from './combiner-view.ts';
import { stepRows, type FormulaRow } from './wizard/formula.ts';
import { esc, gotoBoxButton } from './wizard/math-view.ts';
import type { FormulaMaps } from './wizard/steps.ts';
import { activeTown, setAll, tabStyle, type PickerTown } from './wizard/town-picker.ts';

/** The steps with a formula strip beside their boxes, in step order. */
export const STRIP_STEPS = ['students', 'extra_weight', 'sparse_small', 'spending_town', 'state_figure', 'result'] as const satisfies readonly StepKey[];
export type StripStep = (typeof STRIP_STEPS)[number];

/** The steps whose numbers depend on the town: one tab per ticked town above each. */
export const TAB_STEPS = ['spending_town', 'result', 'compare'] as const satisfies readonly StepKey[];
export type TabStep = (typeof TAB_STEPS)[number];

export const isStripStep = (step: string | undefined): step is StripStep => (STRIP_STEPS as readonly string[]).includes(step ?? '');
export const isTabStep = (step: string | undefined): step is TabStep => (TAB_STEPS as readonly string[]).includes(step ?? '');

/** What the strips are drawn from: a result, or why there is none. */
export type StripSource =
  /** The plan ran. `noTown` says why no town can be shown (`noTownText`), for a strip with no town tree to read. */
  | { kind: 'ran'; result: CombinerResult; noTown: string }
  /** The plan did not run: too few districts, or boxes to fix. */
  | { kind: 'plan'; plan: Exclude<CombinerPlan, { kind: 'ready' }> }
  /** The page has no parameter set for the year. */
  | { kind: 'missing'; message: string };

/** A strip: the engine's rows, lines of markup saying why there are none, or nothing (the holder hides). */
export type Strip = { kind: 'rows'; rows: FormulaRow[] } | { kind: 'lines'; lines: string[] } | { kind: 'none' };

/** The membership totals a strip reads: `/model/`'s, plus the total before the floor. */
const membershipRoots = (m: MembershipResult): CalcNode[] => [
  m.total,
  m.enteredHeadcountBothYears,
  m.gradeWeightTotal,
  m.demographicWeightTotal,
  m.allWeightsTotal,
  m.beforeHoldHarmless,
];

/** The root nodes of one strip: see the file comment. A town with no tree (or none) reads as no town. */
export function stripRoots(result: CombinerResult, town: string | null, step: StripStep): CalcNode[] {
  const tree = town === null ? undefined : result.townTrees.find((t) => t.town === town);
  if (step === 'spending_town') return tree ? [tree.pooled.billedRate] : [result.pooled.spending, result.pooled.perPupil];
  if (step === 'result') return tree ? [tree.pooled.billedRate] : [];
  const first = result.townTrees[0];
  return [
    ...membershipRoots(result.pooled.membership),
    result.pooled.spending,
    result.pooled.perPupil,
    ...(first ? [first.pooled.billedRate] : []),
  ];
}

/**
 * The rows with every engine id in their words read as a name ("town/winooski" → "Winooski"), as
 * Result's "Show the work" reads them (`plainText`): the row's name, its "In legal words"
 * explanation, its Needs line, its estimate note and each term's name. Nothing else changes.
 */
export function plainRows(rows: readonly FormulaRow[], data: CombinerData): FormulaRow[] {
  const plain = (text: string): string => plainText(text, data);
  return rows.map((row) => ({
    ...row,
    name: plain(row.name),
    explanation: plain(row.explanation),
    needs: row.needs === null ? null : plain(row.needs),
    estimateNote: row.estimateNote === null ? null : plain(row.estimateNote),
    terms: row.terms.map((term) => ({ ...term, name: plain(term.name) })),
  }));
}

/** One strip's rows, for the town on the open tab (ignored on the district-wide steps). */
export function stripRowsFor(
  result: CombinerResult,
  town: string | null,
  step: StripStep,
  blank: ReadonlySet<string>,
  maps: FormulaMaps,
): FormulaRow[] {
  return stepRows(result.ctx, stripRoots(result, town, step), step, blank, COMBINER_STEP_SET, maps);
}

/**
 * A plan that did not run, as lines for a strip: its message, then each box
 * to fix. A box on another step gets a "Go to step N" button, as a Needs line
 * does on `/model/`.
 */
export function planLines(plan: Exclude<CombinerPlan, { kind: 'ready' }>, step: StepKey, maps: FormulaMaps): string[] {
  if (plan.kind === 'too_few') return [esc(plan.message)];
  return [
    esc(plan.message),
    ...plan.items.map((item) => {
      const at = item.box === null ? undefined : COMBINER_STEP_SET.stepOfBox.get(item.box);
      const n = at === undefined || at === step ? 0 : COMBINER_STEP_SET.numberOf(at);
      return n > 0 && item.box !== null ? `${esc(item.text)} ${gotoBoxButton(item.box, n, maps)}` : esc(item.text);
    }),
  ];
}

/**
 * What one strip draws, for the open town. Never throws: a plan that did not run draws its own lines.
 * A strip with no rows because no town can be shown never says "Nothing to work out": on a step with
 * tabs the tab holder already says why (`tabHolderMarkup`), so the strip draws nothing; elsewhere,
 * with no town tree at all, the strip says why.
 */
export function stripFor(source: StripSource, town: string | null, step: StripStep, blank: ReadonlySet<string>, maps: FormulaMaps): Strip {
  if (source.kind === 'missing') return { kind: 'lines', lines: [esc(source.message)] };
  if (source.kind === 'plan') return { kind: 'lines', lines: planLines(source.plan, step, maps) };
  const { result } = source;
  const rows = stripRowsFor(result, town, step, blank, maps);
  if (rows.length > 0) return { kind: 'rows', rows };
  if (isTabStep(step) && !result.townTrees.some((t) => t.town === town)) return { kind: 'none' };
  if (result.townTrees.length === 0) return { kind: 'lines', lines: [esc(source.noTown)] };
  return { kind: 'rows', rows };
}

// ---------------------------------------------------------------------------
// The town picker
// ---------------------------------------------------------------------------

/** The engine's words for a town with no common level of appraisal (`runCombiner`'s town reason, without the town). */
const NO_CLA = 'the common level of appraisal is not on file';
/** The engine's lead-in on a blank row's reason; the picker says the rest. */
const ENGINE_LEAD = /^not computable yet: /;

/**
 * Why a town cannot be shown, as a kind: `blend`, the engine made no tree for it
 * (taxed by more than one district, one of them outside the pool: `runCombiner`'s
 * only such case); `no_cla`, its
 * common level of appraisal is not on file. Null when it can be shown.
 */
export type TownWhy = 'blend' | 'no_cla' | null;

/** A picker town with the kind of its reason, so the reasons can be grouped (`noTownText`). */
export interface CombinerPickerTown extends PickerTown {
  why: TownWhy;
}

/**
 * The picker's towns, in the result's order. A town the engine has no tree for
 * (taxed by more than one district, one of them outside the pool) carries the
 * engine's reason, in names; a
 * town with no common level of appraisal carries that reason.
 */
export function pickerTowns(result: CombinerResult, data: CombinerData): CombinerPickerTown[] {
  const trees = new Set(result.townTrees.map((t) => t.town));
  return result.towns.map((row) => {
    let reason: string | null = null;
    let why: TownWhy = null;
    if (!trees.has(row.town)) {
      reason = plainText((row.notComputable ?? 'not worked out').replace(ENGINE_LEAD, ''), data);
      why = 'blend';
    } else if (row.cla === null) {
      reason = NO_CLA;
      why = 'no_cla';
    }
    return { slug: row.town, label: nameOf(row.town, data), cla: row.cla, reason, why };
  });
}

/**
 * The ticks after the town list changed (new picks): a town the visitor saw
 * keeps its tick or untick, a town new to the list starts ticked, and a town
 * that cannot be shown is never ticked. At least one stays ticked while one can be.
 */
export function carryTicks(ticks: ReadonlySet<string>, known: ReadonlySet<string>, towns: readonly PickerTown[]): Set<string> {
  const next = new Set(towns.filter((t) => t.reason === null && (ticks.has(t.slug) || !known.has(t.slug))).map((t) => t.slug));
  return next.size > 0 ? next : setAll(towns, false);
}

const COUNT_WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
const countWord = (n: number): string => COUNT_WORDS[n] ?? String(n);

/** One short sentence for `n` towns that share a kind of reason. Names are left to the picker. */
function reasonSentence(why: Exclude<TownWhy, null>, n: number): string {
  const one = n === 1;
  const towns = `${countWord(n)} ${one ? 'town' : 'towns'}`;
  if (why === 'blend') {
    return one
      ? `${towns} is taxed by more than one district, so its rate cannot be shown as one number.`
      : `${towns} are each taxed by more than one district, so their rates cannot be shown as one number.`;
  }
  return one
    ? `${towns} has no common level of appraisal (how its listed values compare to sale prices), so its rate cannot be worked out.`
    : `${towns} have no common level of appraisal (how their listed values compare to sale prices), so their rates cannot be worked out.`;
}

/**
 * When no town can be shown: why, one short sentence per kind of reason, with a
 * count (the picker lists the towns and their districts). Null while some town can be.
 */
export function noTownText(towns: readonly CombinerPickerTown[]): string | null {
  if (towns.some((t) => t.reason === null)) return null;
  if (towns.length === 0) return 'The districts you picked list no towns.';
  const kinds: ReadonlyArray<Exclude<TownWhy, null>> = ['blend', 'no_cla'];
  return kinds
    .map((why) => [why, towns.filter((t) => t.why === why).length] as const)
    .filter(([, n]) => n > 0)
    .map(([why, n]) => reasonSentence(why, n))
    .join(' ');
}

/** The picker's body: "Select all" / "Select none", then one checkbox per town (its CLA, or why it can't be shown). */
export function pickerMarkup(towns: readonly PickerTown[], ticks: ReadonlySet<string>): string {
  const items = towns.map((t, i) => {
    const name = esc(t.label);
    const slug = esc(t.slug);
    if (t.reason !== null) {
      const id = `combiner-town-why-${i}`;
      return (
        `<li class="is-blocked"><label><input type="checkbox" data-town="${slug}" disabled aria-describedby="${id}"> ${name}</label> ` +
        `<small id="${id}">Can’t be shown: ${esc(t.reason)}.</small></li>`
      );
    }
    const checked = ticks.has(t.slug) ? ' checked' : '';
    return (
      `<li><label><input type="checkbox" data-town="${slug}"${checked}> ${name}</label> ` +
      `<small>common level of appraisal ${esc(formatValue(t.cla, 'ratio'))}</small></li>`
    );
  });
  return (
    '<p class="field-help">Tick a town to see its numbers in the table below and on the Spending, Result and new formula steps. At least one town stays ticked.</p>' +
    '<p class="combiner-town-all"><button type="button" data-towns-all="on">Select all</button> ' +
    '<button type="button" data-towns-all="off">Select none</button></p>' +
    `<ul class="combiner-town-list">${items.join('')}</ul>`
  );
}

// ---------------------------------------------------------------------------
// The tabs
// ---------------------------------------------------------------------------

/** A tab strip: tabs or a select (`tabStyle`), the town that is open, and one entry per ticked town that can be shown. */
export interface TabsView {
  style: 'tabs' | 'select';
  active: string;
  towns: Array<{ slug: string; label: string }>;
}

/** The tab strip for the ticks, with `current` open while it is ticked. Null when no town can be shown. */
export function tabsView(towns: readonly PickerTown[], ticks: ReadonlySet<string>, current: string | null): TabsView | null {
  const active = activeTown(ticks, towns, current);
  if (active === null) return null;
  const shown = towns.filter((t) => t.reason === null && ticks.has(t.slug)).map((t) => ({ slug: t.slug, label: t.label }));
  return { style: tabStyle(shown.length), active, towns: shown };
}

/**
 * The tab strip's markup: `role="tab"` buttons (the holder is the tablist; only
 * the open tab is in the tab order, the arrow keys move between them), or a
 * labelled select. `panel` is the id of the strip the tabs show.
 */
export function tabsMarkup(step: TabStep, view: TabsView, panel: string): string {
  if (view.style === 'select') {
    const id = `combiner-town-${step}`;
    const options = view.towns.map((t) => `<option value="${esc(t.slug)}"${t.slug === view.active ? ' selected' : ''}>${esc(t.label)}</option>`);
    return `<label for="${id}">Town to show</label> <select id="${id}" data-town-select aria-controls="${esc(panel)}">${options.join('')}</select>`;
  }
  return view.towns
    .map((t, i) => {
      const open = t.slug === view.active;
      return (
        `<button type="button" role="tab" class="wizard-tab" id="${tabId(step, i)}" data-town="${esc(t.slug)}" ` +
        `aria-selected="${open}" tabindex="${open ? 0 : -1}" aria-controls="${esc(panel)}">${esc(t.label)}</button>`
      );
    })
    .join('');
}

/** The id of a step's i-th tab (the strip it shows is labelled by the open one). */
export const tabId = (step: TabStep, index: number): string => `combiner-tab-${step}-${index}`;

/**
 * A tab holder's markup: the tabs; else, while no town can be shown, the reason
 * (`noTownText`), said here once for the step; else nothing (the holder hides).
 */
export function tabHolderMarkup(step: TabStep, view: TabsView | null, noTown: string | null, panel: string): string {
  if (view !== null) return tabsMarkup(step, view, panel);
  return noTown === null ? '' : `<p class="field-help">${esc(noTown)}</p>`;
}
