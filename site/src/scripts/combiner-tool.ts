/**
 * The combiner island: DOM glue for the /combiner page.
 *
 * Everything that decides what runs, what is refused and what words are shown
 * lives in combiner-view.ts and combiner-share.ts, where it is unit-tested.
 * This file reads the form, keeps the list of picked districts, calls
 * `planCombiner` and `runCombiner`, and draws the result. The walkthrough is
 * model-tool.ts's own `renderWalkthrough`, so a combined rate's math looks the
 * same as a single district's on /model.
 *
 * The rules it keeps:
 *   - No colour says good or bad. A change is a signed number and the words
 *     "goes up", "goes down" or "no change", the same way in both directions.
 *   - Nothing is ranked or called good or bad.
 *   - A blank is named, never filled in. A district that cannot be combined is
 *     listed on step 2 only with its reason and no Add button; one that arrives
 *     anyway (from a study group, a supervisory union or a link) is listed as
 *     left out, with its reason, on the Check step and in the result.
 *
 * Steps 1 to 3 (Start, Your districts, Check your group) are drawn here from the
 * rows and words in combiner-groups.ts. `picked` (every pick, in the order added)
 * is the only state; the start-card choice and the search texts are view state.
 *
 * The page is a wizard (wizard/shell.ts), built last: it opens where the link asks
 * (combinerOpeningStep, then clampOpeningStep), and step 2's Next needs two districts
 * that can be combined (canLeaveDistricts), with the reason said beside Next.
 *
 * Steps 3 to 8 draw a formula strip beside their boxes with the wizard's own math view
 * (renderMath), from the engine's tagged nodes; the spending and result strips show one
 * town at a time, by tab. Which tree and which town are decided in combiner-strips.ts.
 *
 * Result's town table lists the ticked towns (and every town that can't be shown, with its
 * reason); step 9 draws the foundation card for the open tab's town and a row per ticked town.
 * Which rows, the FY2025 box and the left-out line are decided in combiner-result.ts.
 */

import {
  formatValue,
  runCombiner,
  type CalcNode,
  type CombinerResult,
  type CombinerTownRow,
  type DeflatorRecord,
  type FoundationYear,
  type InputEstimate,
  type StepKey,
} from '@vt-budget/model';

import type { PrefillSpending } from './adm-prefill.ts';
import { COMBINER_CARD_LABELS, combinerFy2025, foundationForTowns, type CombinerFoundation } from './combiner-foundation.ts';
import { createChangeGate, formSignature, type FormControl } from './combiner-form-gate.ts';
import { COPY, effectiveMode, lowerLimitAvailable, lowerNotice } from './combiner-lower-limit.ts';
import {
  MEANING_TEXT,
  blockedCount,
  canLeaveDistricts,
  allLongTerm,
  allPublishedWeights,
  hiddenBoxes,
  cantRunText,
  checkSummary,
  clampOpeningStep,
  countSourceLine,
  countsLeftOut,
  districtNotes,
  districtRows,
  firstRows,
  groupRows,
  groupSizeText,
  leftOutHeading,
  matchText,
  meterLabel,
  moreText,
  nextNote,
  pooledText,
  readyCountText,
  startReset,
  studentsLine,
  studentsNote,
  suCantRunText,
  suRows,
  togglePick,
  trayLeftOutText,
  trayNote,
  type CheckSummary,
  type DistrictRow,
  type GroupRow,
  type SuRow,
} from './combiner-groups.ts';
import {
  combinerBoxValues,
  compareLinkFields,
  compareRows,
  districtTodayText,
  fy2025Fill,
  fy2025LinkNote,
  fy2025TouchedAfter,
  leftOutLine,
  linkedFy2025,
  resultTableView,
  sharedTodayLine,
  step9View,
  type PickOrigin,
} from './combiner-result.ts';
import {
  SUPPORTED_YEARS,
  combinerOpeningStep,
  decodeCombiner,
  linkFigureNote,
  linkTicks,
  linkTowns,
  shareCombinerUrl,
  unknownDistrictNote,
  type CombinerShareState,
  type LinkNote,
} from './combiner-share.ts';
import { COMBINER_COMPARE_BOXES, COMBINER_STEP_SET, makeCombinerMaps, withCardBoxes, withoutHiddenBoxes } from './combiner-steps.ts';
import {
  carryTicks,
  isStripStep,
  isTabStep,
  noTownText,
  pickerMarkup,
  pickerTowns,
  plainRows,
  stripFor,
  tabId,
  tabHolderMarkup,
  tabsView,
  type CombinerPickerTown,
  type StripSource,
  type TabStep,
} from './combiner-strips.ts';
import {
  COUNT_MISTAKE_LINK,
  COUNT_MISTAKE_PATH,
  COUNT_MISTAKE_TEXT,
  admScale,
  admScaleText,
  blockerList,
  countMistakeLine,
  changeText,
  combinedSubgroupEstimate,
  subgroupEstimateText,
  schoolLine,
  leftOutText,
  MIN_DISTRICTS_MESSAGE,
  nameOf,
  plainText,
  planCombiner,
  pooledAct84Start,
  pooledAct84Text,
  readyPicks,
  publishedRateNote,
  rateText,
  resultStatus,
  stateDensity,
  stateDensityText,
  studentsFactLabel,
  type CombinerData,
  type CountMode,
} from './combiner-view.ts';
import { clearFoundationCard, renderFoundationCard, yearFromSlider } from './foundation-card-view.ts';
import { foundationOrNull, foundationSetOf } from './foundation-params.ts';
import {
  homesteadBaseRate,
  liveSets,
  publishedStatewideAverage,
  renderWalkthrough,
  statusClass,
  statusLabel,
  toParameterSet,
  type RawParameterSet,
} from './model-tool.ts';
import { track } from '../lib/track.ts';
import { attachCombinerActions } from './report/combiner-actions.ts';
import { userPickEntities } from './combiner-user-picks.ts';
import { attachTrackerListeners } from './wizard/wizard-tracker-dom.ts';
import { startTracking, trackerConfigFor, createWizardTracker, type WizardTracker } from './wizard/wizard-tracker.ts';
import { offerProjection, type TownProjections } from './student-projection.ts';
import { studentSource } from './student-source.ts';
import { nextStatewideAverage } from './statewide-average.ts';
import {
  SCHOOL_LIST_HELP,
  combinerRowCount,
  fillAllSchoolIn,
  fillSchoolIn,
  picksKey,
  readExtraSchools,
  schoolEstimateRows,
  type SchoolInChoice,
} from './combiner-school-rows.ts';
import { densityCeilingOf, suggestSchoolsForPicks, type SchoolYears } from './district-schools.ts';
import { COMBINER_SCHOOL_SUGGESTIONS, mountSuggestions, type SchoolSuggestions } from './district-schools-dom.ts';
import { COMBINER_ROW_BOXES, rowId } from './small-school-rows.ts';
import { COMBINER_SCHOOL_ROWS, mountSchoolRows } from './small-school-rows-dom.ts';
import { blankBoxes } from './wizard/boxes.ts';
import { stepRows } from './wizard/formula.ts';
import { lightChips, renderMath, renderMathNote } from './wizard/math-view.ts';
import { initWizard } from './wizard/shell.ts';
import { mountTips } from './wizard/tips-dom.ts';
import { activeTown, setAll, toggleTick } from './wizard/town-picker.ts';

/** The form's text fields, by share-state key and DOM id. */
const TEXT_INPUTS = [
  ['factor', 'combiner-factor'],
  ['act84', 'combiner-act84'],
  ['density', 'combiner-density'],
  ['statePlaced', 'combiner-state-placed'],
  ['poverty', 'combiner-poverty'],
  ['el', 'combiner-el'],
  ['school', 'combiner-school'],
  ['enrollment', 'combiner-enrollment'],
  ['avg', 'combiner-avg'],
] as const;

/** The new formula step's boxes (outside the form), by share-state key: `combiner-frate` is `frate`. */
const COMPARE_INPUTS = COMBINER_COMPARE_BOXES.map(
  (id) => [id.replace(/^combiner-/, '') as 'frate' | 'fyield' | 'fy2025', id] as const,
);

// report/combiner-rebuild.ts (`openedCombinerState`) repeats these defaults and applyState's fill rules
// for the printable report; change both together. The Act 84 box is not here: it follows the picks
// (renderAct84, Act 84 Sec. 3(g)(1)), as the density box does.
const DEFAULTS = { factor: '1' } as const;

/** The site's base path, for links the island draws (as my-picker.ts does). */
const SITE_BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

/**
 * How the page moves to a step (0-based) and which step is open: the wizard's, once it is built at the end of
 * `initCombinerTool`.
 */
const nav: { go: (index: number) => void; current: () => number } = { go: () => {}, current: () => -1 };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function byId<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

/** A box's text as a number; null when blank or not a number. */
function numberOrNull(text: string): number | null {
  if (text.trim() === '') return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** A value and, when it is not a plain computed number, the tag saying what kind of blank it is. */
function valueWithStatus(node: CalcNode): HTMLElement {
  const span = el('span');
  span.append(document.createTextNode(formatValue(node.value, node.unit)));
  if (node.status !== 'ok') {
    span.append(document.createTextNode(' '));
    span.append(el('span', `tag ${statusClass(node)}`, statusLabel(node)));
  }
  return span;
}

function list(items: readonly string[], className?: string): HTMLUListElement {
  const ul = el('ul', className);
  for (const item of items) ul.append(el('li', undefined, item));
  return ul;
}

function notice(title: string, items: readonly string[], blocking: boolean): HTMLElement {
  const box = el('div', blocking ? 'notice blocking' : 'notice');
  box.append(el('strong', undefined, title));
  if (items.length > 0) box.append(list(items));
  return box;
}

/** A notice about a link, with its lead sentence between the title and the list. */
function linkNotice(note: LinkNote, blocking: boolean): HTMLElement {
  const box = el('div', blocking ? 'notice blocking' : 'notice');
  box.append(el('strong', undefined, note.title));
  if (note.lead !== '') box.append(el('p', undefined, note.lead));
  if (note.items.length > 0) box.append(list(note.items));
  return box;
}

/** Set a line's text only when it changes, so a live region speaks only news. */
function setText(node: HTMLElement | null, text: string): void {
  if (node && node.textContent !== text) node.textContent = text;
}

/** Fill a lower-limit notice holder: the notice, then the share line as a second paragraph; hidden when there is none. */
function placeLowerNotice(box: HTMLElement | null, notice: { text: string; share: string | null } | null): void {
  if (!box) return;
  const parts = notice === null ? [] : [el('p', undefined, notice.text), ...(notice.share === null ? [] : [el('p', undefined, notice.share)])];
  box.replaceChildren(...parts);
  box.hidden = notice === null;
}

/**
 * The Result step's sentence that the State's FY2026 weighted counts, which the page uses for each district, include
 * the counting mistake the State has said it made, with a link to the page about it (owner decision on PR #172, 2026-12-20).
 */
function countMistakeParagraph(): HTMLElement {
  const p = el('p', 'field-help combiner-count-mistake', `${COUNT_MISTAKE_TEXT} `);
  const link = el('a', undefined, COUNT_MISTAKE_LINK);
  link.href = `${SITE_BASE}${COUNT_MISTAKE_PATH}`;
  p.append(link);
  return p;
}

/** A real button (never a submit), with a spoken name when the visible words need the row's name. */
function button(text: string, className: string, label?: string): HTMLButtonElement {
  const b = el('button', className, text);
  b.type = 'button';
  if (label) b.setAttribute('aria-label', label);
  return b;
}

/** A list row: a name and its small print. The caller adds the meter, count or button. */
function rowItem(title: string, notes: readonly string[], blocked = false): HTMLLIElement {
  const li = el('li', blocked ? 'combiner-row is-blocked' : 'combiner-row');
  const main = el('div', 'combiner-row-main');
  main.append(el('strong', undefined, title));
  for (const note of notes) main.append(el('small', undefined, note));
  li.append(main);
  return li;
}

/** How many of a group's or union's districts can be combined, as a bar with the same counts as its spoken name. */
function meter(counts: { ready: number; total: number }): HTMLElement {
  const bar = el('span', 'combiner-meter');
  bar.setAttribute('role', 'img');
  bar.setAttribute('aria-label', meterLabel(counts));
  const fill = el('span');
  fill.style.width = `${counts.total === 0 ? 0 : (100 * counts.ready) / counts.total}%`;
  bar.append(fill);
  return bar;
}

/** "Use this group" / "Use these", and when the districts can't run, the sentence saying why (the button is then disabled). */
function useButton(text: string, label: string, why: string | null, id: string): { use: HTMLButtonElement; parts: HTMLElement[] } {
  const use = button(text, 'combiner-use', label);
  if (why === null) return { use, parts: [use] };
  use.disabled = true;
  const reason = el('p', 'combiner-cant-run', why);
  reason.id = id;
  use.setAttribute('aria-describedby', id);
  return { use, parts: [use, reason] };
}

/**
 * A search list's parts, built once so its live count line is never replaced: the count, the
 * rows (the first 50), and the line saying how many more typing would reach.
 */
interface ListParts {
  status: HTMLElement;
  rows: HTMLUListElement;
  more: HTMLElement;
}
function listParts(holder: HTMLElement | null): ListParts | null {
  if (!holder) return null;
  const status = el('p', 'field-help combiner-list-status');
  status.setAttribute('aria-live', 'polite');
  const rows = el('ul', 'combiner-list');
  const more = el('p', 'field-help');
  more.hidden = true;
  holder.replaceChildren(status, rows, more);
  return { status, rows, more };
}
function fillList<T>(parts: ListParts | null, all: readonly T[], noun: 'district' | 'supervisory union', draw: (row: T) => HTMLLIElement): void {
  if (!parts) return;
  const { shown, more } = firstRows(all);
  parts.rows.replaceChildren(...shown.map(draw));
  setText(parts.status, matchText(all.length, noun));
  const line = moreText(more);
  parts.more.textContent = line ?? '';
  parts.more.hidden = line === null;
}

/** What step 9 needs that the page hands in from its generated files: FY2025 spending per district, and the price series. */
export interface CombinerFoundationData {
  spending: Readonly<Record<string, Readonly<Record<string, PrefillSpending>>>>;
  series: DeflatorRecord | null;
  /** Projected students by district; null or absent when the build has none. */
  projections?: TownProjections | null;
}

export function initCombinerTool(
  rawSets: RawParameterSet[],
  data: CombinerData,
  foundationData: CombinerFoundationData = { spending: {}, series: null },
  /** The two school years the suggested schools' figures average (small-sparse.json), for their words; null when unknown. */
  schoolYears: SchoolYears = null,
): void {
  const form = byId<HTMLFormElement>('combiner-form');
  const result = byId<HTMLElement>('combiner-result');
  if (!form || !result) return;

  const live = liveSets(rawSets);
  const knownSlugs = new Set(Object.keys(data.districts));
  let picked: string[] = [];
  /** The study group or union whose "Use" button set the picks, for the left-out line (pickOrigin). */
  let pressed: PickOrigin | null = null;
  /**
   * Which student counts the page uses: the published ones, or with the switch on the lowest the
   * State's numbers allow. `setMode` is the only writer. Nothing below keeps a list of the ready
   * districts across a change of it: every list, count and gate is read from `mode` and `picked`
   * when it is drawn, so turning the switch off leaves the picks as they are and the districts
   * that need it drop to the left-out lists.
   */
  let mode: CountMode = 'published';
  const setMode = (next: CountMode): void => {
    // While no district needs the switch it is hidden, and a link's switch is ignored (Q34).
    mode = effectiveMode({ lowerLimits: next === 'lower_limits' }, data);
  };
  // The boxes filled from the picks read these, never `picked`: the result runs
  // on the districts that can be combined, so they must describe the same ones.
  const readyNow = (): string[] => readyPicks(picked, data, mode);

  // --- Year ----------------------------------------------------------------
  const yearSelect = byId<HTMLSelectElement>('combiner-year');
  const years = [...new Set([...live.map((s) => s.fiscal_year), ...SUPPORTED_YEARS])].sort((a, b) => a - b);
  if (yearSelect) {
    yearSelect.replaceChildren();
    for (const year of years) {
      const runnable = SUPPORTED_YEARS.has(year) && year === data.fiscal_year;
      const option = el('option', undefined, runnable ? `FY${year}` : `FY${year} (not ready yet)`);
      option.value = String(year);
      option.disabled = !runnable;
      yearSelect.append(option);
    }
    yearSelect.value = String(data.fiscal_year);
    // The year sits on the Start step, before the form's element (it is tied to the form by its
    // `form` attribute), so its change does not reach the form's listener below.
    yearSelect.addEventListener('change', () => update());
  }

  // --- Steps 1 to 3: Start, Your districts, Check your group ----------------
  const root = form.closest<HTMLElement>('[data-wizard]') ?? document.body;
  const search = byId<HTMLInputElement>('combiner-search');
  const showBlocked = byId<HTMLInputElement>('combiner-show-blocked');
  const suSearch = byId<HTMLInputElement>('combiner-su-search');
  const tray = byId<HTMLElement>('combiner-tray');
  const trayNoteLine = byId<HTMLElement>('combiner-tray-note');
  // Beside Next: why a move did not happen. Set after a Back, Next or bar click; cleared once the picks are enough.
  const nextNoteLine = byId<HTMLElement>('combiner-next-note');
  const check = byId<HTMLElement>('combiner-check');
  const needNotes = [...root.querySelectorAll<HTMLElement>('[data-need-districts]')];
  const districtList = listParts(byId<HTMLElement>('combiner-district-list'));
  const suList = listParts(byId<HTMLElement>('combiner-su-list'));

  /** New picks: redraw the list, the tray and Check, then the boxes and the result. */
  function setPicks(next: string[]): void {
    picked = next;
    renderPicks();
    update();
  }

  /** The wizard tracker, once made (below). Click handlers run after that. */
  let tracker: WizardTracker | null = null;

  /** setPicks for a visitor's own Add / Use click: reports the districts it added, by slug (never a removal). */
  function setPicksByUser(next: string[]): void {
    const added = userPickEntities(picked, next);
    setPicks(next);
    for (const slug of added) tracker?.districtSelected(slug, 'combiner');
  }

  /** "Use this group" / "Use these": every member (Check lists the ones that can't be combined), then step 2. */
  function useAll(slugs: readonly string[], origin: PickOrigin): void {
    if (search) search.value = '';
    pressed = origin;
    setPicksByUser([...slugs]);
    nav.go(1);
  }

  /** This district's Add / Take out button in a list, after the list was redrawn. */
  const buttonFor = (holder: HTMLElement | null | undefined, slug: string): HTMLButtonElement | undefined =>
    [...(holder?.querySelectorAll<HTMLButtonElement>('button[data-slug]') ?? [])].find((b) => b.dataset.slug === slug);

  // Start: a card opens its chooser; "I'll pick them myself" starts with none.
  const cards = [...root.querySelectorAll<HTMLButtonElement>('[data-start]')];
  for (const card of cards) {
    card.setAttribute('aria-pressed', 'false');
    card.addEventListener('click', () => {
      const choice = card.dataset.start;
      for (const c of cards) c.setAttribute('aria-pressed', String(c === card));
      for (const chooser of root.querySelectorAll<HTMLElement>('[data-chooser]')) chooser.hidden = chooser.dataset.chooser !== choice;
      const reset = startReset(choice);
      if (reset) {
        if (search) search.value = reset.search;
        setPicks(reset.picks);
      }
    });
  }

  // The study groups, in groupRows' order. Redrawn at load and on every change of the mode, because
  // each card's count ("3 of 3 can run, 2 with lowest counts") and its button depend on it.
  function groupItem(row: GroupRow): HTMLLIElement {
    const li = rowItem(row.name, [row.names], !row.canRun);
    li.append(meter(row), el('span', 'combiner-count', readyCountText(row)));
    const { use, parts } = useButton('Use this group', `Use this group: ${row.name}`, cantRunText(row), `combiner-group-${row.number}-why`);
    use.dataset.group = String(row.number);
    use.addEventListener('click', () => useAll(row.memberSlugs, { kind: 'group', number: row.number }));
    li.append(...parts);
    return li;
  }
  const groupList = byId<HTMLElement>('combiner-group-list');
  function renderGroupList(): void {
    if (!groupList) return;
    // A redraw by a pressed "Use" button must not drop its focus: find the same group's button again.
    const active = document.activeElement;
    const keep = active instanceof HTMLButtonElement && groupList.contains(active) ? (active.dataset.group ?? null) : null;
    const ul = el('ul', 'combiner-list');
    ul.append(...groupRows(data, mode).map(groupItem));
    groupList.replaceChildren(ul);
    if (keep !== null) {
      [...groupList.querySelectorAll<HTMLButtonElement>('button[data-group]')].find((b) => b.dataset.group === keep)?.focus();
    }
  }
  // First drawn in the load block below, once a link has set the mode (`applyState`).

  // The supervisory unions, filtered by their search box.
  function suItem(row: SuRow): HTMLLIElement {
    const why = suCantRunText(row);
    const li = rowItem(row.name, [], why !== null);
    li.append(meter(row), el('span', 'combiner-count', readyCountText(row)));
    const { use, parts } = useButton('Use these', `Use these: ${row.name}`, why, `combiner-${row.slug.replace(/[^a-z0-9]+/gi, '-')}-why`);
    use.addEventListener('click', () => useAll(row.districts, { kind: 'union', slug: row.slug }));
    li.append(...parts);
    return li;
  }
  const renderSuList = (): void => fillList(suList, suRows(data, suSearch?.value ?? '', mode), 'supervisory union', suItem);
  suSearch?.addEventListener('input', renderSuList);

  // Step 2's list: Add / Take out on the districts that can be combined; the others only with
  // the switch on, each with its reason and no button.
  function districtItem(row: DistrictRow): HTMLLIElement {
    const li = rowItem(row.name, districtNotes(row), !row.ready);
    // A district that runs only on lowest counts says so, right after its name.
    if (row.lowerLimit) li.querySelector('strong')?.after(el('span', 'combiner-tag', COPY.tag));
    if (row.ready) {
      const word = picked.includes(row.slug) ? 'Take out' : 'Add';
      const toggle = button(word, 'combiner-toggle', `${word} ${row.name}`);
      toggle.dataset.slug = row.slug;
      toggle.addEventListener('click', () => {
        setPicksByUser(togglePick(picked, row.slug, data, mode));
        // The list was redrawn: keep focus on this district's button, which now says the other word.
        buttonFor(districtList?.rows, row.slug)?.focus();
      });
      li.append(toggle);
    }
    return li;
  }
  const renderDistrictList = (): void =>
    fillList(
      districtList,
      districtRows(data, { query: search?.value ?? '', showBlocked: showBlocked?.checked === true, mode }),
      'district',
      districtItem,
    );
  search?.addEventListener('input', renderDistrictList);
  showBlocked?.addEventListener('change', renderDistrictList);

  // The lower-limit switch (step 1). It is outside the form, like the show-blocked box, so it has its own
  // listener. The words that follow the mode: the count of districts that can't be combined, and the
  // status line under each step's heading (shown only while the switch is on).
  const lowerSwitch = byId<HTMLInputElement>('combiner-lower-limits');
  // The switch and its help are hidden while no district needs them (lowerLimitAvailable).
  const switchAvailable = lowerLimitAvailable(data);
  const switchWrap = byId<HTMLElement>('combiner-lower-switch');
  if (switchWrap) switchWrap.hidden = !switchAvailable;
  const blockedCountEl = byId<HTMLElement>('combiner-blocked-count');
  // The show-blocked box and its help are hidden while every listed district can be combined.
  const showBlockedWrap = byId<HTMLElement>('combiner-show-blocked-wrap');
  const statusLines = [...root.querySelectorAll<HTMLElement>('[data-lower-status]')];
  function drawModeWords(): void {
    const on = mode === 'lower_limits';
    // A browser can bring back a ticked box on a reload; the box always shows the mode.
    if (lowerSwitch) lowerSwitch.checked = on;
    const blocked = blockedCount(data, mode);
    if (blockedCountEl) blockedCountEl.textContent = String(blocked);
    if (showBlockedWrap) showBlockedWrap.hidden = blocked === 0;
    for (const line of statusLines) {
      line.textContent = on ? COPY.statusLine : '';
      line.hidden = !on;
    }
  }
  lowerSwitch?.addEventListener('change', () => {
    setMode(lowerSwitch.checked ? 'lower_limits' : 'published');
    drawModeWords();
    // Every list is drawn again from `mode` and `picked` (the district list inside renderPicks): the picks stay as they are.
    renderGroupList();
    renderSuList();
    renderPicks();
    update();
    // Only the new state of the switch is sent: no district names, no counts.
    track('lower_limits_toggled', { checked: lowerSwitch.checked }, { page: root.dataset.page });
  });

  // The tray: the picks that can be combined, each with Take out; its live line says the size and,
  // while the group can't run, asks for two.
  function renderTray(summary: CheckSummary, canGoOn: boolean): void {
    if (tray) {
      const parts: HTMLElement[] = [];
      if (summary.students.length > 0) {
        const ul = el('ul', 'combiner-list');
        summary.students.forEach(({ slug, name }, index) => {
          const li = rowItem(name, []);
          const out = button('Take out', 'combiner-toggle', `Take out ${name}`);
          out.dataset.slug = slug;
          out.addEventListener('click', () => {
            setPicks(togglePick(picked, slug, data, mode));
            // The pressed button is gone: focus the next one, or the one before it, or the search
            // box once the tray is empty.
            const left = [...tray.querySelectorAll<HTMLButtonElement>('button[data-slug]')];
            (left[Math.min(index, left.length - 1)] ?? search)?.focus();
          });
          li.append(out);
          ul.append(li);
        });
        parts.push(ul);
      }
      const leftOut = trayLeftOutText(summary);
      if (leftOut) parts.push(el('p', 'field-help', leftOut));
      tray.replaceChildren(...parts);
    }
    setText(trayNoteLine, trayNote(summary));
    trayNoteLine?.classList.toggle('combiner-need', !canGoOn);
  }

  // Check your group: who is pooled, with student counts; who is left out and why.
  function renderCheck(summary: CheckSummary, canGoOn: boolean): void {
    if (!check) return;
    const checkLower = byId<HTMLElement>('combiner-check-lower');
    const parts: HTMLElement[] = [el('h3', undefined, groupSizeText(summary))];
    // The Check lines for the districts run on lowest counts, in the holder beside the list (hidden when none).
    const lowerLines = summary.lowerLimit ?? [];
    const lowerSlugs = new Set(lowerLines.map((l) => l.slug));
    if (checkLower) {
      checkLower.replaceChildren(...lowerLines.flatMap((l, i) => (i === 0 ? [el('span', undefined, l.line)] : [el('br'), el('span', undefined, l.line)])));
      checkLower.hidden = lowerLines.length === 0;
    }
    if (summary.students.length > 0) {
      const students = list(summary.students.map((s) => `${s.name}: ${studentsLine(summary, s.slug)}`));
      // A district run on lowest counts says so after its name, so its figure never stands alone.
      summary.students.forEach((s, i) => {
        if (lowerSlugs.has(s.slug)) students.children[i]?.append(el('span', 'combiner-tag', COPY.tag));
      });
      parts.push(students);
      const pooled = pooledText(summary);
      if (pooled) parts.push(el('p', 'combiner-pooled', pooled));
      const slugs = summary.students.map((s) => s.slug);
      parts.push(el('p', 'field-help', studentsNote(data.fiscal_year, allLongTerm(slugs, data))));
      // Where each district's counts come from (Q35).
      const source = countSourceLine(slugs, data);
      if (source) parts.push(el('p', 'field-help combiner-count-source', source));
    }
    if (summary.leftOut.length > 0) {
      parts.push(el('h4', undefined, leftOutHeading(summary.leftOut.length)));
      parts.push(list(summary.leftOut.map((d) => `${d.name}: ${d.reason}`)));
      if (countsLeftOut(summary.leftOut)) {
        const fold = el('details', 'notice-more');
        fold.append(el('summary', undefined, 'What does that mean?'), el('p', undefined, MEANING_TEXT));
        if (mode === 'lower_limits') fold.append(el('p', undefined, COPY.meaningMore));
        parts.push(fold);
      }
    }
    if (!canGoOn) {
      parts.push(el('p', 'combiner-need', MIN_DISTRICTS_MESSAGE));
      const back = button('Go back to step 2', 'combiner-go-back');
      back.dataset.goStep = '2';
      parts.push(back);
    }
    check.replaceChildren(...parts);
  }

  /** Everything drawn from the picks on steps 2 and 3, and the "Go back to step 2" lines on steps 3 to 9. */
  function renderPicks(): void {
    const summary = checkSummary(picked, data, mode);
    const canGoOn = canLeaveDistricts(picked, data, mode);
    renderDistrictList();
    renderTray(summary, canGoOn);
    renderCheck(summary, canGoOn);
    for (const note of needNotes) note.hidden = canGoOn;
    if (canGoOn) setText(nextNoteLine, nextNote(false));
    // AOE's long-term counts already hold State-placed students: no box for them then (Q39).
    const included = allLongTerm(summary.students.map((s) => s.slug), data);
    const statePlacedGroup = byId<HTMLElement>('combiner-state-placed-group');
    const statePlacedIncluded = byId<HTMLElement>('combiner-state-placed-included');
    if (statePlacedGroup) statePlacedGroup.hidden = included;
    if (statePlacedIncluded) statePlacedIncluded.hidden = !included;
    // AOE's own weighted amounts already count lower-income students, English learners and small schools for
    // every pick: no boxes for them then, and a line in their place (Q42, Q44).
    const published = allPublishedWeights(summary.students.map((s) => s.slug), data);
    const countsGroup = byId<HTMLElement>('combiner-counts-group');
    const countsIncluded = byId<HTMLElement>('combiner-counts-included');
    const schoolGroup = byId<HTMLElement>('combiner-school-group');
    const schoolIncluded = byId<HTMLElement>('combiner-school-included');
    for (const box of [countsGroup, schoolGroup]) if (box) box.hidden = published;
    for (const line of [countsIncluded, schoolIncluded]) if (line) line.hidden = !published;
  }

  // "Go back to step 2", on the Check step and above steps 3 to 9.
  root.addEventListener('click', (event) => {
    const go = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-go-step]') : null;
    if (go) nav.go(Number(go.dataset.goStep) - 1);
  });

  // --- The small-school rows, and which district each school is in ---------
  // Row 1 is in the page; rows 2..10 are made from the page's template (small-school-rows-dom.ts). Each
  // row's district list holds the ready picks; a row whose district is no longer picked goes back to
  // "Pick a district", so the plan asks for one at that row (Review Focus 2).
  const schoolInChoices = (): SchoolInChoice[] => readyNow().map((slug) => ({ value: slug, label: nameOf(slug, data) }));
  /** The suggested schools' block, made just below (Remove tells it which row went). */
  let schoolSuggestions: SchoolSuggestions | null = null;
  const schoolRows = mountSchoolRows(document, {
    ...COMBINER_SCHOOL_ROWS,
    onRowMade: (row) => fillSchoolIn(document, byId<HTMLSelectElement>(rowId(COMBINER_ROW_BOXES.district, row)), schoolInChoices()),
    onRemove: (row) => schoolSuggestions?.rowRemoved(row),
    onChange: () => update(),
  });
  function renderSchoolIn(): void {
    fillAllSchoolIn(document, schoolRows.rowCount(), schoolInChoices());
  }

  // --- The picked districts' small schools, offered with a tick ------------------
  // Nothing is filled until the visitor ticks a school: the tick fills a free row (name, enrollment and
  // district) and marks the enrollment an estimate (the share link's `school_est`). New picks clear only the
  // rows ticks filled for a district no longer picked (owner's ruling); a row ticked in a district still
  // picked keeps its tick, and typed rows stay. The same picks keep every tick (district-schools-dom.ts).
  /** The rows' estimate marks, by enrollment box id. */
  const schoolEstimates = new Map<string, InputEstimate>();
  /** True while update() draws the block: a clear it makes then is part of that run, not a new one. */
  let drawingSuggestions = false;
  schoolSuggestions = mountSuggestions(document, {
    ...COMBINER_SCHOOL_SUGGESTIONS,
    rows: schoolRows,
    estimates: schoolEstimates,
    density: () => numberOrNull(byId<HTMLInputElement>('combiner-density')?.value ?? ''),
    ceiling: () => (yearParams === null ? null : densityCeilingOf(yearParams)),
    onChange: () => {
      if (!drawingSuggestions) update();
    },
    onFieldSet: (id) => tracker?.fieldChanged(id, 'suggestion'),
    groupOf: (school) => nameOf(school.district ?? '', data),
    keepsOwnedRow: (school) => readyNow().includes(school.district ?? ''),
  });
  /** Draws the block for the ready picks (the same picks only refresh it). */
  function renderSchoolSuggestions(): void {
    const picks = readyNow();
    drawingSuggestions = true;
    try {
      schoolSuggestions?.show(picksKey(picks), suggestSchoolsForPicks(picks, data), schoolYears);
    } finally {
      drawingSuggestions = false;
    }
  }

  // --- Density, from the State's figure for the picked districts' towns ------
  // The box starts from AOE's sparsity file (the July 1 estimate the fiscal year
  // uses, over land plus water area) and follows the picks until the visitor
  // types in it or opens a link that carries a figure. The button puts the
  // State's figure back. /model/ keeps its Census figure (Q45).
  const densityInput = byId<HTMLInputElement>('combiner-density');
  const densityNote = byId<HTMLElement>('combiner-density-note');
  const densityUse = byId<HTMLButtonElement>('combiner-density-use');
  let densityTouched = false;
  function renderDensity(): void {
    const d = stateDensity(readyNow(), data);
    if (densityNote) densityNote.textContent = stateDensityText(d);
    const figure = d?.density ?? null;
    if (densityUse) densityUse.hidden = figure === null || !densityTouched || densityInput?.value === String(figure);
    if (densityInput && !densityTouched) densityInput.value = figure === null ? '' : String(figure);
  }
  densityInput?.addEventListener('input', () => {
    densityTouched = true;
  });
  densityUse?.addEventListener('click', () => {
    densityTouched = false;
    update();
  });

  // --- The pooled Act 84 decrease, from the picks' largest ---------------------
  // 2024 Acts No. 84, Sec. 3(g)(1), added by 2024 Acts No. 183, Sec. 17: a combined district gets the greatest
  // decrease of the districts it joins. The box starts there and follows the picks until the visitor types in it
  // or opens a link that carries a figure; the button puts the start back (owner decision on PR #172, 2026-12-20).
  const act84Input = byId<HTMLInputElement>('combiner-act84');
  const act84Note = byId<HTMLElement>('combiner-act84-note');
  const act84Use = byId<HTMLButtonElement>('combiner-act84-use');
  let act84Touched = false;
  function renderAct84(): void {
    const start = String(pooledAct84Start(readyNow(), data).value);
    setText(act84Note, pooledAct84Text(readyNow(), data));
    if (act84Use) act84Use.hidden = !act84Touched || act84Input?.value === start;
    if (act84Input && !act84Touched) act84Input.value = start;
  }
  act84Input?.addEventListener('input', () => {
    act84Touched = true;
  });
  act84Use?.addEventListener('click', () => {
    act84Touched = false;
    update();
  });

  // --- Estimates for lower-income students and English learners -----------
  // A box holds the page's estimate only while its checkbox is ticked: typing
  // unticks it, so a typed number is never labeled an estimate.
  const SUBGROUPS = [
    { key: 'poverty', kind: 'frl', input: 'combiner-poverty', use: 'combiner-poverty-use', note: 'combiner-poverty-note' },
    { key: 'el', kind: 'ell', input: 'combiner-el', use: 'combiner-el-use', note: 'combiner-el-note' },
  ] as const;
  const subgroupChecks = new Map<'poverty' | 'el', HTMLInputElement | null>();
  for (const g of SUBGROUPS) {
    const check = byId<HTMLElement>(g.use)?.querySelector('input') ?? null;
    subgroupChecks.set(g.key, check);
    byId<HTMLInputElement>(g.input)?.addEventListener('input', () => {
      if (check) check.checked = false;
    });
    check?.addEventListener('change', () => {
      if (check.checked) tracker?.fieldChanged(g.input, 'suggestion');
      // The field names a form box, never its value.
      track('estimate_suggestion_toggled', { field: `combiner-${g.key}`, checked: check.checked }, { page: root.dataset.page });
    });
  }
  function renderSubgroupEstimates(): void {
    for (const g of SUBGROUPS) {
      const e = combinedSubgroupEstimate(readyNow(), data, g.kind);
      const note = byId<HTMLElement>(g.note);
      if (note) note.textContent = subgroupEstimateText(e, g.kind);
      const label = byId<HTMLElement>(g.use);
      const check = subgroupChecks.get(g.key) ?? null;
      if (label) {
        label.hidden = e === null;
        const text = label.querySelector('span');
        const lower = e !== null && (e.withheld.length > 0 || e.missing.length > 0);
        if (text) text.textContent = lower ? 'Use lower limit estimate' : 'Use estimate';
      }
      const input = byId<HTMLInputElement>(g.input);
      if (check?.checked && input) input.value = e === null ? '' : String(e.sum);
    }
  }

  // --- The picked districts' schools, beside the small-school boxes --------
  const schoolList = byId<HTMLElement>('combiner-school-list');
  function renderSchoolList(): void {
    if (!schoolList) return;
    schoolList.replaceChildren();
    const groups = picked
      .map((slug) => ({ slug, schools: data.districts[slug]?.schools ?? [] }))
      .filter((g) => g.schools.length > 0);
    if (groups.length === 0) return;
    schoolList.append(el('p', 'field-help', SCHOOL_LIST_HELP));
    for (const g of groups) {
      schoolList.append(el('h4', undefined, nameOf(g.slug, data)));
      schoolList.append(list(g.schools.map(schoolLine)));
    }
  }

  // --- Form <-> state --------------------------------------------------------
  function readState(): CombinerShareState {
    const state: CombinerShareState = {
      year: Number(yearSelect?.value ?? data.fiscal_year),
      districts: [...picked],
      factor: '',
      act84: '',
      density: '',
      statePlaced: '',
      poverty: '',
      el: '',
      school: '',
      enrollment: '',
      schoolIn: byId<HTMLSelectElement>(COMBINER_ROW_BOXES.district)?.value ?? '',
      avg: '',
      povertyEstimate: subgroupChecks.get('poverty')?.checked === true,
      elEstimate: subgroupChecks.get('el')?.checked === true,
    };
    for (const [key, id] of TEXT_INPUTS) state[key] = byId<HTMLInputElement>(id)?.value ?? '';
    // Small-school rows 2..10, as typed; left out when none has text, so the state is the one it was before the rows.
    const extraSchools = readExtraSchools((id) => byId<HTMLInputElement>(id)?.value ?? '', schoolRows.rowCount());
    if (extraSchools.length > 0) state.extraSchools = extraSchools;
    // The rows whose enrollment is a ticked suggestion's figure (an estimate), left out when there are none.
    const estimated = schoolEstimateRows(schoolEstimates, (id) => byId<HTMLInputElement>(id)?.value ?? '', schoolRows.rowCount());
    if (estimated.length > 0) state.schoolEstimates = estimated;
    // The link carries the switch only when it is on (an off switch leaves the field out).
    if (mode === 'lower_limits') state.lowerLimits = true;
    if (students?.isProjected()) state.projected = true;
    // The card's three boxes, by compareLinkFields: the FY2025 box and the statewide rate only when they
    // differ from what the page fills in (the members' sum, the base rate).
    const box = (id: string): string => byId<HTMLInputElement>(id)?.value ?? '';
    Object.assign(
      state,
      compareLinkFields({ fy2025: box('combiner-fy2025'), frate: box('combiner-frate'), fyield: box('combiner-fyield') }, fy2025Sum()?.value ?? null, baseRate),
    );
    return state;
  }

  function applyState(state: CombinerShareState): void {
    picked = [...state.districts];
    // The switch first, before any list is drawn: the link's `lower=1` turns it on, any other link leaves it off.
    setMode(state.lowerLimits === true ? 'lower_limits' : 'published');
    if (lowerSwitch) lowerSwitch.checked = mode === 'lower_limits';
    students?.select(state.projected === true);
    // The small-school rows the link carries are made before any box is filled (a link with only `school_3` makes rows 2 and 3).
    schoolRows.ensureRows(combinerRowCount(state));
    for (const [key, id] of TEXT_INPUTS) {
      const input = byId<HTMLInputElement>(id);
      if (input && state[key] !== '') input.value = state[key];
    }
    // A linked FY2025 figure that is not a number is ignored like a blank (linkedFy2025).
    const linked = { ...state, fy2025: linkedFy2025(state.fy2025) };
    for (const [key, id] of COMPARE_INPUTS) {
      const input = byId<HTMLInputElement>(id);
      const value = linked[key] ?? '';
      if (input && value !== '') input.value = value;
    }
    if (state.density !== '') densityTouched = true;
    // A linked Act 84 figure is the sharer's own: it stays as the picks change.
    if (state.act84 !== '') act84Touched = true;
    // A linked FY2025 number is the sharer's own: it stays as the picks change.
    fy2025Touched = fy2025TouchedAfter(fy2025Touched, { kind: 'link', value: state.fy2025 });
    const pc = subgroupChecks.get('poverty');
    const ec = subgroupChecks.get('el');
    if (pc && state.povertyEstimate) pc.checked = true;
    if (ec && state.elEstimate) ec.checked = true;
    renderSchoolIn();
    const schoolIn = byId<HTMLSelectElement>(COMBINER_ROW_BOXES.district);
    if (schoolIn && state.schoolIn !== '' && picked.includes(state.schoolIn)) schoolIn.value = state.schoolIn;
    // Rows 2..10: each box the link fills, and each row's district once its list holds the picks.
    for (const r of state.extraSchools ?? []) {
      const set = (base: string, value: string): void => {
        const box = byId<HTMLInputElement | HTMLSelectElement>(rowId(base, r.row));
        if (box) box.value = value;
      };
      if (r.school !== '') set(COMBINER_ROW_BOXES.name, r.school);
      if (r.enrollment !== '') set(COMBINER_ROW_BOXES.enrollment, r.enrollment);
      if (r.schoolIn !== '' && picked.includes(r.schoolIn)) set(COMBINER_ROW_BOXES.district, r.schoolIn);
    }
    // A linked estimate mark stays on its row's enrollment, so sharing again keeps it; typing in the box drops it.
    for (const row of state.schoolEstimates ?? []) schoolEstimates.set(rowId(COMBINER_ROW_BOXES.enrollment, row), { how: 'a suggestion carried in the shared link' });
  }

  // --- Result ---------------------------------------------------------------
  const parameterSet = live.find((s) => s.fiscal_year === data.fiscal_year);
  const yearParams = parameterSet ? toParameterSet(parameterSet) : null;
  // Step 9's foundation builds read the foundation set through the result's own context, so the
  // combiner runs on the year's set joined to it (combiner-foundation.ts). Joining adds keys only:
  // no current-law number changes. With no foundation set (or a clash) the card is left out.
  const params =
    yearParams === null ? null : (foundationOrNull(yearParams, foundationSetOf(rawSets), false, foundationData.series)?.parameters ?? yearParams);
  /** The statewide rate box starts at the year's base homestead rate, as on /model/. */
  const baseRate = yearParams === null ? null : homesteadBaseRate(yearParams);

  // --- Step 9's FY2025 box ------------------------------------------------------
  // It starts at the members' AOE figures added up (only when each has one) and follows the picks
  // until the visitor types in it, or opens a link that carries a figure.
  const card = byId<HTMLElement>('combiner-foundation-card');
  const fy2025Box = byId<HTMLInputElement>('combiner-fy2025');
  const fy2025Note = card?.querySelector<HTMLElement>('[data-fy2025-source]') ?? null;
  let fy2025Touched = false;
  // The student-counts switch: our projection is for the picks as they are now, so each build asks again.
  const students = studentSource(card ?? root, () => {
    const picks = readyNow();
    return picks.length < 2
      ? { ok: false, reason: 'Pick at least two districts first to use our projection.' }
      : offerProjection(foundationData.projections ?? null, picks, data.fiscal_year, (slug) => nameOf(slug, data));
  });
  const fy2025Sum = (): { value: number; note: string } | null => combinerFy2025(readyNow(), foundationData.spending);
  function renderFy2025(): void {
    const fill = fy2025Fill(fy2025Touched, fy2025Sum(), readyNow().length);
    if (fy2025Box && fill.value !== null) fy2025Box.value = fill.value;
    setText(fy2025Note, fill.note);
  }

  const admScaleLine = byId<HTMLElement>('combiner-adm-scale');
  /** What the form held at the last run: the `change` that follows a typed box's `input` has nothing new (createChangeGate). */
  const changeGate = createChangeGate();
  function update(): void {
    renderSchoolIn();
    renderSchoolSuggestions();
    renderSchoolList();
    renderDensity();
    renderAct84();
    renderSubgroupEstimates();
    renderFy2025();
    if (admScaleLine) admScaleLine.textContent = admScaleText(admScale(readyNow(), data, mode), mode);
    renderResult();
    drawStrips();
    if (form) changeGate.ran(formSignature(form.elements as unknown as Iterable<FormControl>));
  }

  // --- Formula strips, town tabs and the town picker (steps 3 to 9) ----------
  // Drawn from the last recompute (`source`); a tab or a tick redraws them without recomputing.
  // The rules (which tree, which town, which lines) are in combiner-strips.ts.
  const pageMaps = makeCombinerMaps((slug) => nameOf(slug, data));
  /**
   * The maps for the current picks: a box the page hides (renderPicks) leads nowhere, so a figure the State
   * published for every pick is not shown as the visitor's number.
   */
  const stripMaps = () => {
    const slugs = readyNow();
    return withoutHiddenBoxes(pageMaps, new Set(hiddenBoxes(slugs, data)));
  };
  const panels = [...root.querySelectorAll<HTMLElement>('[data-wizard-panel]')];
  // Step 9's math box is inside the foundation card, which draws it.
  const strips = [...root.querySelectorAll<HTMLElement>('[data-math]')].filter((holder) => isStripStep(holder.dataset.math));
  const tabHolders = [...root.querySelectorAll<HTMLElement>('[data-tabs]')].filter((holder) => isTabStep(holder.dataset.tabs));
  const picker = byId<HTMLDetailsElement>('combiner-town-picker');
  const pickerBody = el('div', 'combiner-town-picker-body');
  picker?.append(pickerBody);
  for (const holder of strips) holder.id = `combiner-math-${holder.dataset.math}`;
  /** What the tabs show: a step's strip, or on step 9 the card. */
  const panelId = (step: TabStep): string => (step === 'compare' ? 'combiner-foundation-card' : `combiner-math-${step}`);

  let source: StripSource = { kind: 'missing', message: '' };
  /** The towns of the last result (none while the plan does not run), the ticked ones, and the open tab's town. */
  let towns: CombinerPickerTown[] = [];
  let ticks = new Set<string>();
  /** Every town listed by the last result that ran: a town new to the list starts ticked (carryTicks). */
  let known = new Set<string>();
  /** A link's ticked towns (`t`), for the first run after it opens; then the ticks carry over (setRan). */
  let linkedTowns: string[] | undefined;
  let ticksFromLink = false;
  let openTown: string | null = null;
  /** Step 9's builds, one per town, on the last result that ran and the card's boxes; null while it did not run. */
  let found: CombinerFoundation | null = null;
  /** A box to focus once the slide to its step ends. */
  let pendingFocus: HTMLElement | null = null;

  // A box marks its step "has blanks" while it is empty; a hidden box never counts (as on /model/).
  const valueOf = (id: string): string | null => {
    const box = document.getElementById(id);
    if (!(box instanceof HTMLInputElement || box instanceof HTMLSelectElement)) return null;
    if (box.hidden || box.closest('[hidden]')) return null;
    return box.value;
  };

  function goToStep(step: StepKey): void {
    const i = COMBINER_STEP_SET.ids.indexOf(step);
    if (i >= 0) nav.go(i);
  }

  function focusBox(id: string): void {
    const box = document.getElementById(id);
    if (!box) return;
    const i = panels.indexOf(box.closest<HTMLElement>('[data-wizard-panel]') as HTMLElement);
    if (i < 0 || i === nav.current()) {
      box.focus();
      return;
    }
    pendingFocus = box;
    nav.go(i);
  }

  /** The plan did not run: no towns to list (the ticks stay for when it runs again), no step 9. */
  function setNoRun(next: Exclude<StripSource, { kind: 'ran' }>): void {
    source = next;
    towns = [];
    found = null;
    students?.sync();
  }

  /** The plan ran: list its towns, carrying the ticks over, and build step 9 on it. */
  function setRan(result: CombinerResult): void {
    const listed = pickerTowns(result, data);
    // The first run after a link ticks its towns (every town for a link without `t`); later runs carry the ticks over.
    ticks = ticksFromLink ? linkTicks(linkedTowns, listed) : carryTicks(ticks, known, listed);
    ticksFromLink = false;
    known = new Set(listed.map((t) => t.slug));
    towns = listed;
    source = { kind: 'ran', result, noTown: noTownText(listed) ?? '' };
    buildStep9();
  }

  /** Every strip, tab strip and the picker, from `source`, for the open town; then the Result table, step 9 and the left-out lines. */
  function drawStrips(): void {
    // While the plan does not run there are no towns: the open town waits for it to run again.
    if (source.kind === 'ran') openTown = activeTown(ticks, towns, openTown);
    const blank = blankBoxes(COMBINER_STEP_SET.allBoxes, valueOf, () => true);
    const maps = stripMaps();
    for (const holder of strips) {
      const step = holder.dataset.math;
      if (!isStripStep(step)) continue;
      const strip = stripFor(source, openTown, step, blank, maps);
      if (strip.kind === 'rows') renderMath(holder, plainRows(strip.rows, data), goToStep, focusBox, COMBINER_STEP_SET, maps);
      else if (strip.kind === 'lines') renderMathNote(holder, strip.lines, focusBox);
      else holder.replaceChildren(); // empty: the box hides (.wizard-math:empty)
    }
    drawTabs();
    if (picker) {
      picker.hidden = towns.length === 0;
      pickerBody.innerHTML = pickerMarkup(towns, ticks);
    }
    drawTownTable();
    drawStep9();
    drawLeftOut();
  }

  function drawTabs(): void {
    const view = tabsView(towns, ticks, openTown);
    const none = source.kind === 'ran' ? noTownText(towns) : null;
    for (const holder of tabHolders) {
      const step = holder.dataset.tabs;
      if (!isTabStep(step)) continue;
      const isList = view !== null && view.style === 'tabs';
      // On Result the table below says why no town can be shown, so the tab holder does not say it too.
      holder.innerHTML = tabHolderMarkup(step, view, step === 'result' ? null : none, panelId(step));
      holder.hidden = holder.innerHTML === '';
      if (isList) {
        holder.setAttribute('role', 'tablist');
        holder.setAttribute('aria-label', 'Town to show');
      } else {
        holder.removeAttribute('role');
        holder.removeAttribute('aria-label');
      }
      // Each tab strip shows one panel: a step's formula strip, or on step 9 the card.
      const panel = byId<HTMLElement>(panelId(step));
      if (panel && view !== null && view.style === 'tabs') {
        panel.setAttribute('role', 'tabpanel');
        panel.setAttribute('aria-labelledby', tabId(step, view.towns.findIndex((t) => t.slug === view.active)));
      } else if (panel) {
        panel.removeAttribute('role');
        panel.removeAttribute('aria-labelledby');
      }
    }
  }

  /** Open a town's tab on every step, and keep focus on the tab strip it was opened from. */
  function openTab(slug: string, from: HTMLElement): void {
    openTown = slug;
    drawStrips();
    from.querySelector<HTMLElement>('[aria-selected="true"], select')?.focus();
  }
  const TAB_KEYS: Record<string, (i: number, n: number) => number> = {
    ArrowRight: (i, n) => (i + 1) % n,
    ArrowLeft: (i, n) => (i - 1 + n) % n,
    Home: () => 0,
    End: (_, n) => n - 1,
  };
  for (const holder of tabHolders) {
    holder.addEventListener('click', (event) => {
      const tab = event.target instanceof Element ? event.target.closest<HTMLElement>('[role="tab"]') : null;
      if (tab?.dataset.town) openTab(tab.dataset.town, holder);
    });
    // The spending step's tabs sit inside the form: a town pick is not a box, so the form never sees it.
    holder.addEventListener('input', (event) => event.stopPropagation());
    holder.addEventListener('change', (event) => {
      event.stopPropagation();
      if (event.target instanceof HTMLSelectElement) openTab(event.target.value, holder);
    });
    holder.addEventListener('keydown', (event) => {
      const move = TAB_KEYS[event.key];
      const tabs = [...holder.querySelectorAll<HTMLElement>('[role="tab"]')];
      const i = event.target instanceof HTMLElement ? tabs.indexOf(event.target) : -1;
      if (move === undefined || i < 0) return;
      event.preventDefault();
      const slug = tabs[move(i, tabs.length)]?.dataset.town;
      if (slug) openTab(slug, holder);
    });
  }

  // The picker sits on the Result step, outside the form: a tick redraws, it does not recompute.
  picker?.addEventListener('change', (event) => {
    const slug = event.target instanceof HTMLInputElement ? event.target.dataset.town : undefined;
    if (slug === undefined) return;
    ticks = toggleTick(ticks, slug, towns);
    drawStrips();
    [...pickerBody.querySelectorAll<HTMLElement>('input[data-town]')].find((box) => box.dataset.town === slug)?.focus();
  });
  picker?.addEventListener('click', (event) => {
    const all = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-towns-all]')?.dataset.townsAll : undefined;
    if (all === undefined) return;
    ticks = setAll(towns, all === 'on');
    drawStrips();
    pickerBody.querySelector<HTMLElement>(`[data-towns-all="${all}"]`)?.focus();
  });

  // --- Step 9: the new formula ------------------------------------------------------
  // The card is drawn from the open tab's town (the payment, limit and gap are the same for every
  // town); the table under its two rates has one row per ticked town. A tab, a tick or the year
  // slider redraws; only the card's boxes and a new result rebuild.
  const slider = byId<HTMLInputElement>('combiner-foundation-year');
  const compareTowns = byId<HTMLElement>('combiner-compare-towns');
  const readCardBox = (id: string): string | null => byId<HTMLInputElement>(id)?.value ?? null;

  function buildStep9(): void {
    const projection = students?.sync() ?? null;
    found =
      source.kind === 'ran'
        ? foundationForTowns(source.result, { boxes: combinerBoxValues(readCardBox, baseRate), series: foundationData.series, projection })
        : null;
  }

  function drawStep9(): void {
    if (!card) return;
    // The step's notice follows the run it shows: drawn for a run that used a lowest count, hidden otherwise.
    placeLowerNotice(byId<HTMLElement>('combiner-lower-notice-card'), source.kind === 'ran' ? lowerNotice(source.result, readyNow(), data) : null);
    const hideTowns = (): void => {
      if (!compareTowns) return;
      compareTowns.replaceChildren();
      compareTowns.hidden = true;
    };
    // Show the card before reading the boxes: a box inside a hidden card is never blank.
    card.hidden = false;
    const blank = blankBoxes(COMBINER_STEP_SET.allBoxes, valueOf, () => true);
    const year = yearFromSlider(slider?.value ?? '');
    const maps = stripMaps();
    const view = step9View(source, found, openTown, year, blank, maps);
    if (view.kind === 'hidden') {
      clearFoundationCard(card);
      hideTowns();
      return;
    }
    // The view looks for /model/'s slider by its id; this card's slider is wired below.
    if (view.kind === 'plan') {
      // The plan did not run: a card of dashes, its boxes still there to type in, and the plan's reason
      // with its "Go to step N" button in the math box, as on steps 3 to 8.
      renderFoundationCard(card, view.model, () => drawStep9(), (box) => renderMathNote(box, view.lines, focusBox));
      hideTowns();
    } else if (source.kind === 'ran') {
      const { ctx } = source.result;
      const { build } = view;
      // Step 9's math box knows the card's own boxes, so a blank one is named there.
      const cardMaps = withCardBoxes(maps);
      renderFoundationCard(
        card,
        view.model,
        () => drawStep9(),
        (box) =>
          renderMath(
            box,
            plainRows(stepRows(ctx, build.rootsFor(year), 'compare', blank, COMBINER_STEP_SET, cardMaps), data),
            goToStep,
            focusBox,
            COMBINER_STEP_SET,
            cardMaps,
          ),
      );
      if (found !== null) drawCompareTowns(source.result, found, year);
    }
    slider?.setAttribute('aria-valuetext', `${view.model.year}: ${view.model.yearWords}`);
  }

  /** Step 9's per-town table: each ticked town's rate if combined, under today's rules and under the new formula. */
  function drawCompareTowns(outcome: CombinerResult, foundation: CombinerFoundation, year: FoundationYear): void {
    if (!compareTowns) return;
    const rows = compareRows(outcome, foundation, year, ticks);
    compareTowns.hidden = rows.length === 0;
    if (rows.length === 0) {
      compareTowns.replaceChildren();
      return;
    }
    const wrap = el('div', 'scroll-x');
    const table = el('table', 'combiner-towns');
    table.append(el('caption', undefined, `Each town in ${year}`));
    const head = el('tr');
    for (const [text, numeric] of [
      ['Town', false],
      ['Common level of appraisal', true],
      [COMBINER_CARD_LABELS.todayRate, true],
      [COMBINER_CARD_LABELS.foundationRate, true],
      [COMBINER_CARD_LABELS.changeFromToday, false],
    ] as const) {
      const th = el('th', numeric ? 'numeric' : undefined, text);
      th.scope = 'col';
      head.append(th);
    }
    table.appendChild(el('thead')).append(head);
    const body = el('tbody');
    for (const row of rows) {
      const tr = el('tr');
      const name = el('th', undefined, nameOf(row.town, data));
      name.scope = 'row';
      tr.append(
        name,
        el('td', 'numeric', row.cla),
        el('td', 'numeric', row.combinedTodayText),
        el('td', 'numeric', row.combinedFoundationText),
        el('td', 'combiner-change', row.differenceText),
      );
      body.append(tr);
    }
    table.append(body);
    wrap.append(table);
    compareTowns.replaceChildren(
      wrap,
      el(
        'p',
        'field-help',
        'Both rates are for the districts combined. This page can’t work out a town’s rate today. The State does ' +
          'not publish all the counts it needs. The towns shown are the ones ticked in “Which towns do you want to see?” on the Result step.',
      ),
    );
  }

  // The card's boxes and its year slider sit outside the form: a box rebuilds step 9, the slider only redraws it.
  card?.addEventListener('input', (event) => {
    if (event.target === slider) {
      drawStep9();
      return;
    }
    if (event.target === fy2025Box) {
      fy2025Touched = fy2025TouchedAfter(fy2025Touched, { kind: 'typed' });
      renderFy2025();
    }
    buildStep9();
    drawStep9();
  });
  // A card box with focus lights its chips in the math box (as on /model/).
  card?.addEventListener('focusin', (event) => {
    lightChips(root, event.target instanceof HTMLInputElement && event.target.id !== '' ? event.target.id : null);
  });
  card?.addEventListener('focusout', () => lightChips(root, null));

  // --- The left-out lines (Result and step 9) -------------------------------------
  const leftOutLines = [byId<HTMLElement>('combiner-left-out'), byId<HTMLElement>('combiner-left-out-card')];
  function drawLeftOut(): void {
    // With no town to show there are no rates, so the line does not say "These rates".
    const text = source.kind === 'ran' ? leftOutLine(picked, data, pressed, source.noTown === '', mode) : null;
    for (const line of leftOutLines) {
      if (!line) continue;
      setText(line, text ?? '');
      line.hidden = text === null;
    }
  }

  // The result is rebuilt on every keystroke, so it is not a live region. This
  // one line is, and it changes only when the counts it gives change.
  const resultStatusLine = byId<HTMLElement>('combiner-result-status');
  function announce(text: string): void {
    if (resultStatusLine && resultStatusLine.textContent !== text) resultStatusLine.textContent = text;
  }

  function renderResult(): void {
    if (!result) return;
    result.replaceChildren();
    // Hidden unless this run used a lowest count (set again below, after the run).
    const lowerBox = byId<HTMLElement>('combiner-lower-notice');
    placeLowerNotice(lowerBox, null);
    if (!params) {
      const missing = `This page has no numbers for FY${data.fiscal_year}, so it cannot work anything out.`;
      setNoRun({ kind: 'missing', message: missing });
      result.append(notice(missing, [], true));
      announce(missing);
      return;
    }
    const plan = planCombiner(readState(), data);
    if (plan.kind === 'too_few') {
      setNoRun({ kind: 'plan', plan });
      result.append(el('p', 'combiner-message', plan.message));
      if (plan.leftOut.length > 0) result.append(el('p', 'combiner-message', leftOutText(plan.leftOut)));
      announce(resultStatus(plan, null));
      return;
    }
    if (plan.kind === 'input') {
      setNoRun({ kind: 'plan', plan });
      result.append(
        notice(
          plan.message,
          plan.items.map((item) => item.text),
          true,
        ),
      );
      announce(resultStatus(plan, null));
      return;
    }
    const outcome = runCombiner(params, plan.members, plan.options);
    setRan(outcome);
    announce(resultStatus(plan, outcome));
    placeLowerNotice(lowerBox, lowerNotice(outcome, readyNow(), data));
    if (plan.leftOut.length > 0) result.append(el('p', 'combiner-message', leftOutText(plan.leftOut)));
    renderSummary(outcome, result);
    renderRegister(outcome, result);
  }

  function renderSummary(outcome: CombinerResult, container: HTMLElement): void {
    container.append(el('h3', undefined, 'The combined district'));
    const facts = el('dl', 'facts');
    const fact = (term: string, value: HTMLElement | string) => {
      facts.append(el('dt', undefined, term));
      const dd = el('dd');
      dd.append(value);
      facts.append(dd);
    };
    fact('Districts', String(outcome.members.length));
    fact('Towns', String(outcome.towns.length));
    const scale = admScale(
      outcome.members.map((m) => m.entity),
      data,
      mode,
    );
    fact(
      studentsFactLabel(data.fiscal_year, scale, mode),
      scale === null
        ? 'none on file'
        : `${scale.complete ? '' : 'at least '}${Math.round(scale.students).toLocaleString('en-US')}`,
    );
    fact(
      'Students counted for the rate (two-year average, plus state-placed students)',
      valueWithStatus(outcome.pooled.membership.longTermMembership),
    );
    fact('Weighted students', valueWithStatus(outcome.pooled.membership.total));
    fact('Education spending', valueWithStatus(outcome.pooled.spending));
    fact('Spending per weighted student', valueWithStatus(outcome.pooled.perPupil));
    container.append(facts);

    container.append(
      el(
        'p',
        undefined,
        'Spending per weighted student, for each district alone and for all of them combined. ' +
          'This is the number the tax rate is built from.',
      ),
    );
    const wrap = el('div', 'scroll-x');
    const table = el('table', 'combiner-members');
    const head = el('tr');
    for (const [text, numeric] of [
      ['District', false],
      ['Students counted for the rate', true],
      ['Weighted students', true],
      ['Spending per weighted student', true],
    ] as const) {
      const th = el('th', numeric ? 'numeric' : undefined, text);
      th.scope = 'col';
      head.append(th);
    }
    table.appendChild(el('thead')).append(head);
    const body = el('tbody');
    const row = (name: string, cells: CalcNode[], strong = false) => {
      const tr = el('tr', strong ? 'combiner-pooled-row' : undefined);
      const th = el('th', undefined, name);
      th.scope = 'row';
      tr.append(th);
      for (const node of cells) {
        const td = el('td', 'numeric');
        td.append(valueWithStatus(node));
        tr.append(td);
      }
      body.append(tr);
    };
    for (const m of outcome.members) {
      row(nameOf(m.entity, data), [m.membership.longTermMembership, m.membership.total, m.perPupil]);
    }
    row(
      'All of them combined',
      [outcome.pooled.membership.longTermMembership, outcome.pooled.membership.total, outcome.pooled.perPupil],
      true,
    );
    table.append(body);
    wrap.append(table);
    container.append(wrap);

    const math = el('details', 'combiner-math');
    math.append(el('summary', undefined, 'Show the math for the combined district’s spending per weighted student'));
    const holder = el('div');
    math.append(holder);
    math.addEventListener('toggle', () => {
      if (math.open && holder.childElementCount === 0) plainWalkthrough(outcome.pooled.perPupil, holder);
    });
    container.append(math);
  }

  /** The math under one town's row. The rate today is shown only when some town has one. */
  function rowMath(row: CombinerTownRow, holder: HTMLElement, anyToday: boolean): void {
    const sides: Array<[string, CombinerTownRow['pooled'], string | null]> = [['Rate if combined', row.pooled, row.notComputable]];
    // A town every serving district joins has no rate today: its note says why (Q30).
    if (anyToday) sides.push([`Rate today, as part of ${districtTodayText(row, data)}`, row.today, row.todayNote ?? row.notComputable]);
    for (const [title, side, whyBlank] of sides) {
      holder.append(el('h4', undefined, title));
      if (side === null) {
        holder.append(el('p', undefined, plainText(whyBlank ?? 'This rate was not worked out.', data)));
        continue;
      }
      const tree = el('div');
      plainWalkthrough(side.billedRate, tree);
      holder.append(tree);
    }
    const published = data.towns[row.town]?.published_homestead_rate ?? null;
    // With a rate today beside it, the page says whose math "today" is; the change never starts from the published rate.
    holder.append(el('h4', undefined, anyToday ? 'Published rate' : 'Published rate (not comparable)'));
    holder.append(
      el(
        'p',
        undefined,
        published === null
          ? 'The State’s published rate for this town is not on file.'
          : anyToday
            ? `The State published ${formatValue(published, 'rate_per_100')} for ${nameOf(row.town, data)}. ` +
              'This page works out its own rate today the same way as the rate if combined, so the change comes from combining, ' +
              'not from a difference between the two.'
            : `The State published ${formatValue(published, 'rate_per_100')} for ${nameOf(row.town, data)}. ` +
              'It cannot be compared with the rate above, which rests on the figures entered on this page.',
      ),
    );
  }

  /**
   * model-tool's walkthrough, with the engine's slugs ("town/fairfax") read
   * out as names ("Fairfax") so the steps read in plain words.
   */
  function plainWalkthrough(node: Parameters<typeof renderWalkthrough>[0], holder: HTMLElement): void {
    renderWalkthrough(node, holder);
    const walker = document.createTreeWalker(holder, NodeFilter.SHOW_TEXT);
    for (let text = walker.nextNode(); text !== null; text = walker.nextNode()) {
      const before = text.nodeValue ?? '';
      const after = plainText(before, data);
      if (after !== before) text.nodeValue = after;
    }
  }

  // The Result table: the ticked towns, and every town that can't be shown with its reason
  // (resultRows). It sits under the town picker; a tick redraws it without recomputing.
  const townsHolder = byId<HTMLElement>('combiner-towns');
  function drawTownTable(): void {
    if (!townsHolder) return;
    if (source.kind !== 'ran') townsHolder.replaceChildren();
    else renderTowns(source.result, townsHolder);
  }

  function renderTowns(outcome: CombinerResult, container: HTMLElement): void {
    const parts: HTMLElement[] = [el('h3', undefined, 'Each town’s home tax rate')];
    // Which rows, the "Showing N of M" line and the no-town reason all come from resultTableView.
    const view = resultTableView(outcome.towns, towns, ticks);
    const shown = view.rows;
    // A member has a rate today when it carries AOE's own weighted amounts (FY2026: every listed district), and
    // its town is served by it alone. The columns appear only when some town shown has one, and only then is the
    // change explained.
    const anyToday = shown.some((r) => r.today !== null);
    parts.push(
      el(
        'p',
        undefined,
        'This is the homestead education tax rate. A homestead is the home where you live. The rate is in dollars ' +
          'for each $100 of home value. ' +
          (anyToday
            ? 'Where a town has both, “today” and “if combined” are worked out by this page the same way, so ' +
              'the change comes from combining and the assumptions listed.'
            : 'The rate today is not worked out for any of these towns, so no change is shown.'),
      ),
    );
    parts.push(
      el(
        'p',
        'combiner-rate-warning',
        anyToday
          ? 'These rates rest on the figures above. Small changes in those figures move the rate a lot. The rate today is this ' +
              'page’s own math for today, done the same way as the rate if combined. For most districts it is the rate the State ' +
              'published. Where it is not, the town’s rate today has a note that gives both.'
          : 'These rates rest on the figures entered above for the combined district. Small changes in those ' +
              'figures move the rate a lot. They cannot be compared with the rate the State published.',
      ),
    );
    const countSource = countSourceLine(outcome.members.map((m) => m.entity), data);
    if (countSource) parts.push(el('p', 'field-help combiner-count-source', countSource));
    // The State's weighted counts include the counting mistake it has said it made (/ltwadm-error/).
    if (countMistakeLine(outcome.members.map((m) => m.entity), data)) parts.push(countMistakeParagraph());
    // No town can be shown: why, once (the rows below each keep their own reason).
    if (view.none !== null) parts.push(el('p', 'field-help', view.none));
    if (view.showing !== null) parts.push(el('p', 'field-help', view.showing));
    // Towns every serving district joins: why their rate today is blank (Q30).
    const sharedToday = sharedTodayLine(shown, data);
    if (sharedToday !== null) parts.push(el('p', 'field-help combiner-shared-today', sharedToday));
    const wrap = el('div', 'scroll-x');
    const table = el('table', 'combiner-towns');
    const head = el('tr');
    const columns: Array<readonly [string, boolean]> = [
      ['Town', false],
      ['District today', false],
      ...(anyToday ? ([['Rate today', true]] as const) : []),
      ['Rate if combined', true],
      ...(anyToday ? ([['Change', false]] as const) : []),
      ['Common level of appraisal', true],
    ];
    for (const [text, numeric] of columns) {
      const th = el('th', numeric ? 'numeric' : undefined, text);
      th.scope = 'col';
      head.append(th);
    }
    table.appendChild(el('thead')).append(head);
    const body = el('tbody');
    // The reason can run to a dozen sentences, so it folds; it is never dropped.
    const why = (text: string): HTMLElement => {
      const fold = el('details', 'combiner-why');
      fold.append(el('summary', undefined, 'Why'));
      fold.append(el('p', 'field-help', plainText(text, data)));
      return fold;
    };
    for (const row of shown) {
      const tr = el('tr');
      const town = el('th', undefined, nameOf(row.town, data));
      town.scope = 'row';
      tr.append(town);
      tr.append(el('td', undefined, districtTodayText(row, data)));
      if (anyToday) {
        const todayCell = el('td', 'numeric', rateText(row.today));
        if (row.todayNote !== undefined) todayCell.append(why(row.todayNote));
        // Where the page's rate today is not the State's published rate, the row says so with both (PR #172).
        const differs = row.todayNote === undefined ? publishedRateNote(row, data) : null;
        if (differs !== null) todayCell.append(why(differs));
        tr.append(todayCell);
      }
      const pooledCell = el('td', 'numeric', rateText(row.pooled));
      if (!anyToday && row.pooled === null && row.notComputable) pooledCell.append(why(row.notComputable));
      tr.append(pooledCell);
      if (anyToday) {
        const change = el('td', 'combiner-change', changeText(row));
        // A town every serving district joins has no change, for the reason it has no rate today (Q30).
        const changeWhy = row.todayNote ?? row.notComputable;
        if (row.direction === null && changeWhy) change.append(why(changeWhy));
        tr.append(change);
      }
      tr.append(el('td', 'numeric', row.cla === null ? 'none on file' : formatValue(row.cla, 'ratio')));
      body.append(tr);

      const mathRow = el('tr', 'combiner-math-row');
      const cell = el('td');
      cell.colSpan = columns.length;
      const details = el('details', 'combiner-math');
      details.append(el('summary', undefined, `Show the math for ${nameOf(row.town, data)}`));
      const holder = el('div');
      details.append(holder);
      details.addEventListener('toggle', () => {
        if (details.open && holder.childElementCount === 0) rowMath(row, holder, anyToday);
      });
      cell.append(details);
      mathRow.append(cell);
      body.append(mathRow);
    }
    table.append(body);
    wrap.append(table);
    container.replaceChildren(...parts, wrap);
  }

  function renderRegister(outcome: CombinerResult, container: HTMLElement): void {
    container.append(el('h3', undefined, 'What we assumed'));
    const assumed = el('ul', 'combiner-assumptions');
    for (const a of outcome.assumptions) {
      const li = el('li');
      li.append(el('strong', undefined, `${a.label}: ${formatValue(a.value, a.unit)}.`));
      li.append(document.createTextNode(` ${plainText(a.rationale, data)}`));
      assumed.append(li);
    }
    container.append(assumed);

    container.append(el('h3', undefined, 'What is missing'));
    const missing = blockerList(outcome, data);
    if (missing.length === 0) {
      container.append(el('p', undefined, 'Nothing. Every number above was worked out.'));
    } else {
      container.append(
        el(
          'p',
          undefined,
          'These figures are blank, so the numbers that need them are not worked out. The page does not ' +
            'fill them in. A line that names one district blocks that district’s rate today.',
        ),
      );
      container.append(list(missing, 'combiner-blockers'));
    }

    if (outcome.caveats.length > 0) {
      container.append(el('h3', undefined, 'Also keep in mind'));
      container.append(list(outcome.caveats.map((c) => plainText(c, data))));
    }
  }

  // --- Load: defaults, then the shared link, then the statewide average ----
  for (const [key, value] of Object.entries(DEFAULTS)) {
    const id = TEXT_INPUTS.find(([k]) => k === key)?.[1];
    const input = id ? byId<HTMLInputElement>(id) : null;
    if (input && input.value === '') input.value = value;
  }

  const linkNotes = byId<HTMLElement>('combiner-link-notes');
  const checkLinkNotes = byId<HTMLElement>('combiner-check-link-notes');
  /** The link's notices, each built fresh: they go on the Check step, and above Result too when the link opens there. */
  const notices: Array<() => HTMLElement> = [];
  if (location.search !== '') {
    const decoded = decodeCombiner(location.search, knownSlugs);
    applyState(decoded.state);
    linkedTowns = decoded.state.towns;
    ticksFromLink = true;
    const unknown = unknownDistrictNote(decoded.unknown);
    if (unknown) notices.push(() => linkNotice(unknown, true));
    // A link's switch is not mentioned while the switch is hidden: the page ignores it then.
    const { lowerLimits: linkedLower, ...linkedRest } = decoded.state;
    const figures = linkFigureNote(
      switchAvailable && linkedLower !== undefined ? { ...linkedRest, lowerLimits: linkedLower } : linkedRest,
      publishedStatewideAverage(parameterSet),
      pooledAct84Start(readyNow(), data).value,
    );
    if (figures) notices.push(() => linkNotice(figures, false));
    const ownFy2025 = fy2025LinkNote(decoded.state.fy2025, fy2025Sum()?.value ?? null);
    if (ownFy2025) notices.push(() => notice(ownFy2025, [], false));
    const ignoredYear = decoded.ignoredYear;
    if (ignoredYear !== null) {
      notices.push(() =>
        notice(
          `This link asked for the year “${ignoredYear}”. This page can only run FY${data.fiscal_year} for now, so that is shown instead.`,
          [],
          true,
        ),
      );
    }
  }
  // Where the page opens: `#step-N`, else by what the link carries; never past step 2 without two
  // districts that can be combined.
  const ids = COMBINER_STEP_SET.ids;
  const opening = clampOpeningStep(combinerOpeningStep(location.search, location.hash, ids), picked, data, mode);
  checkLinkNotes?.append(...notices.map((make) => make()));
  if (opening === ids.indexOf('result')) linkNotes?.append(...notices.map((make) => make()));

  const avgInput = byId<HTMLInputElement>('combiner-avg');
  if (avgInput) {
    const next = nextStatewideAverage(publishedStatewideAverage(parameterSet), avgInput.value, null);
    if (next) avgInput.value = next.field;
  }
  // Step 9's statewide rate starts at the year's base homestead rate, as on /model/ (a linked rate stays).
  const frateInput = byId<HTMLInputElement>('combiner-frate');
  if (frateInput) {
    const next = nextStatewideAverage(baseRate, frateInput.value, null);
    if (next) frateInput.value = next.field;
  }

  // The search boxes, the switch and the pickers sit outside the form, and the Check step holds
  // only buttons, so every input and change the form sees is one of its boxes.
  // A suggested school's checkbox sits in the form too: boxTyped runs first and ignores the block's own
  // events, and a redraw in update() keeps a box being clicked as the visitor set it (district-schools-dom.ts).
  form.addEventListener('input', (event) => schoolSuggestions?.boxTyped(event.target));
  form.addEventListener('input', () => update());
  form.addEventListener('change', () => {
    if (changeGate.changeNeedsRun(formSignature(form.elements as unknown as Iterable<FormControl>))) update();
  });
  form.addEventListener('submit', (event) => event.preventDefault());
  // A box with focus lights its chips in the strips (as on /model/).
  form.addEventListener('focusin', (event) => {
    lightChips(root, event.target instanceof HTMLElement && event.target.id !== '' ? event.target.id : null);
  });
  form.addEventListener('focusout', () => lightChips(root, null));

  // --- Share link --------------------------------------------------------------
  const shareButton = byId<HTMLButtonElement>('combiner-share');
  const shareStatus = byId<HTMLElement>('combiner-share-status');
  shareButton?.addEventListener('click', () => {
    // The ticked towns ride along only when some are unticked, so a link of the default view is as before.
    const shown = linkTowns(ticks, towns);
    const url = shareCombinerUrl(`${location.origin}${location.pathname}`, shown === undefined ? readState() : { ...readState(), towns: shown });
    const clipboard = navigator.clipboard;
    if (clipboard) {
      clipboard.writeText(url).then(
        () => {
          if (shareStatus) shareStatus.textContent = 'Link copied.';
        },
        () => {
          if (shareStatus) shareStatus.textContent = url;
        },
      );
    } else if (shareStatus) {
      shareStatus.textContent = url;
    }
  });

  // --- The printable report and the CSV (Result step; report/combiner-actions.ts) ------------
  // Both read what the page holds at click time. With no run there is nothing to save.
  attachCombinerActions(root, () => {
    if (source.kind !== 'ran' || parameterSet === undefined) return null;
    const shown = linkTowns(ticks, towns);
    const box = (id: string): string => byId<HTMLInputElement>(id)?.value ?? '';
    return {
      share: shown === undefined ? readState() : { ...readState(), towns: shown },
      report: {
        // Every box as it is (readState leaves out the card's boxes that hold where they start).
        state: { ...readState(), fy2025: box('combiner-fy2025'), frate: box('combiner-frate'), fyield: box('combiner-fyield') },
        data,
        result: source.result,
        towns,
        ticks,
        foundation: found,
        set: parameterSet,
        foundationSet: foundationSetOf(rawSets),
        starts: { publishedAverage: publishedStatewideAverage(parameterSet), baseRate, spending: foundationData.spending },
      },
    };
  });

  // The lists that follow the mode are first drawn here, after a link has set it (applyState).
  drawModeWords();
  renderGroupList();
  renderSuList();
  renderPicks();
  update();

  // --- The wizard ----------------------------------------------------------------
  const districtsStep = ids.indexOf('districts');
  /** True while a move the visitor asked for was stopped by step 2's gate. */
  let blocked = false;
  const t = createWizardTracker({ ...trackerConfigFor('combiner', COMBINER_STEP_SET), send: track });
  tracker = t;
  attachTrackerListeners(root, t, window);
  const wizard = initWizard(root, {
    steps: COMBINER_STEP_SET.steps,
    required: Object.fromEntries(COMBINER_STEP_SET.steps.map((s) => [s.id, s.required])),
    isBlank: (id) => blankBoxes([id], valueOf, () => true).has(id),
    // Only step 2 is gated: on past it needs two districts that can be combined. The shell says
    // nothing when it stops a move, so the line beside Next does (afterMove).
    canLeave: (from) => {
      if (from !== districtsStep || canLeaveDistricts(picked, data, mode)) return true;
      blocked = true;
      return false;
    },
    start: opening,
    // A chip or a "Go to step N" link asked for a box on this step: focus it once the slide ends.
    onStep: (i) => {
      t.stepShown(i);
      if (pendingFocus && panels[i]?.contains(pendingFocus)) pendingFocus.focus();
      pendingFocus = null;
    },
  });
  // The opening step never fires onStep. The combiner computes no billed rate, so none to replay.
  startTracking(t, { rateReady: false, opening: wizard.current() });
  mountTips(root, 'combiner');
  /** After a move the visitor asked for: the gate's reason beside Next if it stopped the move, else nothing. */
  function afterMove(): void {
    setText(nextNoteLine, nextNote(blocked));
    blocked = false;
  }
  // The shell's own buttons handle the click first; this runs as it bubbles up.
  root.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('[data-wizard-back], [data-wizard-next], [data-wizard-bar] button')) afterMove();
  });
  nav.go = (index) => {
    wizard.go(index);
    afterMove();
  };
  nav.current = () => wizard.current();
}
