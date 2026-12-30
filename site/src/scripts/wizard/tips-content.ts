// The tips for the three step-by-step tools, as data. Pure: no DOM. `tips-dom.ts` draws them.
// A selector is relative to the step's panel unless the tip says `absolute`.

import type { PageId } from '../../lib/track.ts';

export interface Tip {
  key: string;
  /** Relative to the step's panel; `':panel'` is the panel itself. With `absolute`, relative to the document. */
  selector: string;
  title: string;
  text: string;
  side?: 'top' | 'right' | 'bottom' | 'left';
  /** The selector is resolved against the document, not the step's panel. */
  absolute?: true;
  /**
   * The whole column this tip speaks for, when `selector` is a short anchor at its top. The ? marker
   * sits in that column; the popover points at the anchor, so `side: 'top'` always has room.
   */
  column?: string;
}

/** A ? marker: where it sits (`selector`, the whole column) and the tip it opens. */
export interface Marker {
  key: string;
  selector: string;
  label: string;
  tip: Tip;
}

type Tool = 'model' | 'combiner';

const toolOf = (page: PageId): Tool => (page === 'combiner' ? 'combiner' : 'model');

const MIDDLE_STEPS = ['students', 'extra_weight', 'sparse_small', 'spending_town', 'state_figure'] as const;
type MiddleStep = (typeof MIDDLE_STEPS)[number];

/** Tip 1 of each middle step: what the step is for. */
const PURPOSE: Record<Tool, Record<MiddleStep, string>> = {
  model: {
    students:
      'Here you give the number of students who live in the district and go to school. Use the average for each school year.',
    extra_weight:
      'Some students count extra. That extra is called weight. Students from lower-income homes and students learning English can add weight. Some grades count a little more or less, too.',
    sparse_small:
      'Students in places where few people live can count extra. So can students in very small schools. Here you give the people per square mile and your small schools.',
    spending_town:
      'Here you give what the district spends. You also give the town’s common level of appraisal (how close town values are to real sale prices).',
    state_figure:
      'Here the State turns spending per weighted student (each student counted with any extra weight) into a rate. It uses a dollar figure the State sets each year, called the yield.',
  },
  combiner: {
    students:
      'This is the group you picked and how many students it has. Students are counted in the district where they live and go to school.',
    extra_weight:
      'Some students count extra. That extra is called weight. Where the State has no count for a district, you give the number for the whole group. Some grades count a little more or less, too.',
    sparse_small:
      'Students in places where few people live can count extra. So can students in very small schools. Here you give the people per square mile for the group.',
    spending_town:
      'Here you say how much the new district would spend. A factor of 1 means the same total as now. Each town’s rate also uses its common level of appraisal (how close town values are to real sale prices).',
    state_figure:
      'Here the State turns spending per weighted student (each student counted with any extra weight) into a rate. It uses a dollar figure the State sets each year, called the yield.',
  },
};

// The students step is the first middle step on every page, so it carries the full set of 6:
// the colors and the help live there only. The later steps run 4 tips, each with its own
// boxes and math words, so a visitor does not hear the same popover on every step.
const BOXES_STUDENTS: Record<Tool, string> = {
  model:
    'Load a district and the boxes start from its State figures. You can type your own. A number you type is not a published figure.',
  combiner:
    'This shows each district’s students and the group’s total. These are the State’s long-term counts: students who live in a district and are enrolled, averaged over two school years. Open “Why are some boxes blank?” to read why.',
};
// A column is taller than the screen, so a tip on the whole column gets flipped sideways and covers the
// other column. Tips point at a short anchor at the top of the column instead.
const MATH_ANCHOR = '.wizard-math-title';
const MATH_COLUMN = '.wizard-math';
const MATH_STUDENTS: Tip = {
  key: 'math',
  selector: MATH_ANCHOR,
  column: MATH_COLUMN,
  title: 'The math',
  text: 'This shows the math with your numbers. Read it from the top. Each line is a number, a sign, another number, and what they make.',
  side: 'top',
};
// The combiner’s Students step has no box to click on real data, so its legend skips the yellow sentence.
const LEGEND_TEXT: Record<Tool, string> = {
  model:
    'Click a box and its number lights up yellow in the math. Dashed numbers come from the law. Green numbers were worked out. Click a green number from an earlier step to go back to it.',
  combiner:
    'Numbers with a dashed line come from the law. Green numbers were worked out. Click a green number from an earlier step to go back to it.',
};
const legendFor = (tool: Tool): Tip => ({
  key: 'legend',
  selector: '.wizard-math .wizard-legend',
  title: 'The colors',
  text: LEGEND_TEXT[tool],
  side: 'top',
});
const HELP_LINE = 'Stuck? Open the note under a line to see what the law says.';
const MODEL_HELP_TEXT =
  'Stuck? Under a line in the math, open “In legal words” or “From the law” to see what the law says. A box still to fill shows up in the math as “Needs”.';
const HELP: Record<Tool, Tip> = {
  model: { key: 'help', selector: MATH_ANCHOR, column: MATH_COLUMN, title: 'Need help?', text: MODEL_HELP_TEXT, side: 'top' },
  combiner: {
    key: 'help',
    selector: '.combiner-why-blank > summary',
    title: 'Need help?',
    text: 'Stuck? Open “Why are some boxes blank?” to read why. Under a line in the math, open “In legal words” or “From the law” to see what the law says.',
    side: 'top',
  },
};
const NEXT: Tip = {
  key: 'next',
  selector: '.wizard-foot',
  title: 'Ready?',
  text: 'When you are ready, go to the next step.',
  side: 'top',
  absolute: true,
};

const EXTRA_MATH =
  'This works out the change for each grade group, then the extra weight for students from lower-income homes and students learning English.';
const SPARSE_MATH =
  'This looks up the weight for people per square mile, then works out the weight for small schools. It adds the weights up and checks the total against last year’s count.';

type LaterStep = Exclude<MiddleStep, 'students'>;
/** Words for the boxes and the math of the steps after Students. Each is true of that step alone. */
const LATER: Record<Tool, Record<LaterStep, { boxes: string; math: string }>> = {
  model: {
    extra_weight: {
      boxes: 'These are the counts of students from lower-income homes and students learning English. You can type your own.',
      math: `${EXTRA_MATH} ${HELP_LINE}`,
    },
    sparse_small: {
      boxes: 'These are the people per square mile, any small schools, and last year’s student count.',
      math: `${SPARSE_MATH} ${HELP_LINE}`,
    },
    spending_town: {
      boxes: 'These are what the district spends and the town’s common level of appraisal. Loading a district fills in what it can.',
      math: `This works out spending for each weighted student (each student counted with any extra weight). It then turns the town’s common level of appraisal into a number to divide by. ${HELP_LINE}`,
    },
    state_figure: {
      boxes: 'These are the State’s average spending per student, and amounts for a capital reserve (a building fund) and old building loans (bonds). One more is the Act 84 cut (a short-term cut in some districts’ tax rate).',
      math: `This turns spending for each weighted student into a rate, using the State’s figures. Excess spending (spending far above the State average) and the Act 84 cut can change it. ${HELP_LINE}`,
    },
  },
  combiner: {
    extra_weight: {
      boxes:
        'These are the counts of students from lower-income homes and students learning English for the whole group. A box shows only where the State has no count. Open “Why are some boxes blank?” to read why.',
      math: `${EXTRA_MATH} ${HELP_LINE}`,
    },
    sparse_small: {
      boxes: 'This is the people per square mile for the group, and any small schools. Open “Why are some boxes blank?” to read why.',
      math: `${SPARSE_MATH} ${HELP_LINE}`,
    },
    spending_town: {
      boxes: 'This is the spending factor. It starts at 1, so any change in spending is one you chose.',
      math: `This works out the new district’s spending for each weighted student (each student counted with any extra weight). It then turns each town’s common level of appraisal into a number to divide by. ${HELP_LINE}`,
    },
    state_figure: {
      boxes: 'These are the State’s average spending per weighted student and the Act 84 cut (a short-term cut in some districts’ tax rate). Both start filled in, and you can change them.',
      math: `This turns spending for each weighted student into a rate, using the State’s figures. Excess spending (spending far above the State average) and the Act 84 cut can change it. ${HELP_LINE}`,
    },
  },
};

/** The first short thing in each step's boxes column: a legend, a label, or the fold that opens the column. */
const BOXES_ANCHOR: Record<Tool, Record<MiddleStep, string>> = {
  model: {
    students: '.wizard-boxes legend',
    extra_weight: '.wizard-boxes legend',
    sparse_small: '.wizard-boxes legend',
    spending_town: '.wizard-boxes label',
    state_figure: '.wizard-boxes legend',
  },
  combiner: {
    students: '.wizard-boxes .combiner-check h3',
    extra_weight: '.wizard-boxes .combiner-why-blank > summary',
    sparse_small: '.wizard-boxes .combiner-why-blank > summary',
    spending_town: '.wizard-boxes legend',
    state_figure: '.wizard-boxes legend',
  },
};
const BOXES_COLUMN = '.wizard-boxes';

function middle(tool: Tool, step: MiddleStep): Tip[] {
  const ask: Tip = { key: 'ask', selector: '.wizard-ask', title: 'This step', text: PURPOSE[tool][step], side: 'bottom' };
  if (step === 'students') {
    const boxes: Tip = { key: 'boxes', selector: BOXES_ANCHOR[tool][step], column: BOXES_COLUMN, title: 'The boxes', text: BOXES_STUDENTS[tool], side: 'top' };
    return [ask, boxes, MATH_STUDENTS, HELP[tool], legendFor(tool), NEXT];
  }
  const words = LATER[tool][step];
  const boxes: Tip = { key: 'boxes', selector: BOXES_ANCHOR[tool][step], column: BOXES_COLUMN, title: 'The boxes', text: words.boxes, side: 'top' };
  const math: Tip = { key: 'math', selector: MATH_ANCHOR, column: MATH_COLUMN, title: 'The math', text: words.math, side: 'top' };
  return [ask, boxes, math, NEXT];
}

const START_ASK = 'Pick how you want to begin. You can change the numbers in the boxes later.';

const START: Record<Tool, Tip[]> = {
  model: [
    { key: 'ask', selector: '.wizard-ask', title: 'This step', text: START_ASK, side: 'bottom' },
    {
      key: 'cards',
      selector: '.wizard-cards',
      title: 'Three ways to start',
      text: 'Load a district to fill the boxes from its budget. Use the example for made-up round numbers. Or type your own.',
      side: 'bottom',
    },
    {
      key: 'year',
      selector: '.controls',
      title: 'Which numbers',
      text: 'Pick which set of numbers to use. Each year has its own law and State figures. The example uses made-up round numbers.',
      side: 'top',
    },
    {
      key: 'after',
      selector: '.wizard-cards',
      title: 'After you pick',
      text: 'Pick “Use the example” or “Type my own” and the next step opens by itself. With “Load a district”, pick a district and a year first.',
      side: 'bottom',
    },
  ],
  combiner: [
    {
      key: 'ask',
      selector: '.wizard-ask',
      title: 'This step',
      text: 'Pick how to build your group. Then pick the school year.',
      side: 'bottom',
    },
    {
      key: 'cards',
      selector: '.wizard-cards',
      title: 'Three ways to start',
      text: 'Pick a merger study group (a group of districts the law asked to study joining into larger ones), or a supervisory union. A supervisory union is a set of districts that share one central office. Or pick the districts yourself.',
      side: 'bottom',
    },
    {
      key: 'year',
      selector: '.controls',
      title: 'The school year',
      text: 'Pick the fiscal year. That is the year the money is spent.',
      side: 'top',
    },
    {
      key: 'after',
      selector: '.wizard-cards',
      title: 'After you pick',
      text: 'When you pick a group or a union, the page fills in its districts. Then it moves to the next step. You can add or take out districts there.',
      side: 'bottom',
    },
  ],
};

const DISTRICTS: Tip[] = [
  {
    key: 'ask',
    selector: '.wizard-ask',
    title: 'This step',
    text: 'Search for districts and add the ones you want to study together. You need two or more that can be combined.',
    side: 'bottom',
  },
  {
    key: 'search',
    selector: 'label[for="combiner-search"]',
    title: 'Search',
    text: 'Type part of a name to find a district or a supervisory union (a set of districts that share one central office).',
    side: 'bottom',
  },
  {
    key: 'list',
    selector: '#combiner-district-list',
    title: 'The list',
    text: 'Choose a district here to add it to your group. If “Also show” is there, tick it to see districts that can’t be combined yet. Each one says why.',
    side: 'right',
  },
  {
    key: 'tray',
    selector: '.combiner-tray-box',
    title: 'Your group',
    text: 'These are the districts in your group. Use Take out to remove one.',
    side: 'left',
  },
  {
    key: 'next',
    selector: '.wizard-foot',
    title: 'Ready?',
    text: 'Next waits until your group has two districts that can be combined. If it does not move, read the note beside it.',
    side: 'top',
    absolute: true,
  },
];

const RESULT_MATH: Tip = {
  key: 'math',
  selector: MATH_ANCHOR,
  column: MATH_COLUMN,
  title: 'The rate',
  text: 'This is how your numbers become the tax rate. Read it from the top.',
  side: 'top',
};
const RESULT_HELP: Record<Tool, Tip> = {
  model: { ...HELP.model },
  combiner: {
    key: 'help',
    selector: MATH_ANCHOR,
    column: MATH_COLUMN,
    title: 'Need help?',
    text: 'Stuck? Under a line in the math, open “In legal words” or “From the law” to see what the law says.',
    side: 'top',
  },
};

const RESULT: Record<Tool, Tip[]> = {
  model: [
    RESULT_MATH,
    { key: 'summary', selector: '#summary', title: 'In short', text: 'This sums up the result in a few lines.', side: 'top' },
    {
      key: 'blockers',
      selector: '#blockers',
      title: 'If it is stuck',
      text: 'If a number is missing, it is listed here. Fill in that box and the rate appears.',
      side: 'top',
    },
    {
      key: 'share',
      selector: '.share-tools',
      title: 'Share it',
      text: 'Copy a link to this result. Anyone who opens it sees the same numbers.',
      side: 'top',
    },
    {
      key: 'download',
      selector: '#excel-result',
      title: 'Download',
      text: 'Download the math as an Excel file.',
      side: 'bottom',
    },
    RESULT_HELP.model,
  ],
  combiner: [
    RESULT_MATH,
    {
      key: 'towns',
      selector: 'table.combiner-towns',
      title: 'Each town',
      text: 'This table shows each town’s rate if the districts were combined. Open “Show the math for” a town to see its steps.',
      side: 'right',
    },
    {
      key: 'share',
      selector: '.share-tools',
      title: 'Share or save',
      text: 'Copy a link to this result, open a printable report, or download a CSV file. A CSV file opens in a spreadsheet.',
      side: 'top',
    },
    RESULT_HELP.combiner,
  ],
};

// `.notice-more` is the folded “About this tool” text at the top of each page. The page-help
// tips point outside the panel, so they are absolute.
const COMPARE: Tip[] = [
  {
    key: 'year',
    selector: '.foundation-year',
    title: 'Pick a year',
    text: 'Move the slider to a year from 2030 to 2034. The new formula starts in stages, so each year can give a different answer.',
    side: 'bottom',
  },
  {
    key: 'boxes',
    selector: '.foundation-boxes label',
    title: 'Three boxes',
    text: 'These are the numbers the card uses: FY2025 (the 2024–2025 school year) spending, the statewide rate to assume, and the yield. The yield is the dollars a $1.00 rate raises for each weighted student.',
    side: 'top',
  },
  {
    key: 'math',
    selector: '[data-math=compare] .wizard-math-title',
    column: '[data-math=compare]',
    title: 'The math',
    text: 'This shows the math for the new formula with your numbers. Read it from the top. Green numbers were worked out on an earlier line.',
    side: 'top',
  },
  {
    key: 'about',
    selector: '.notice-more > summary',
    title: 'More about this tool',
    text: 'Open “About this tool” at the top of the page to read what the tool does.',
    side: 'bottom',
    absolute: true,
  },
  {
    key: 'contact',
    selector: '.footer-col a[href$="/who-made-this/"]',
    title: 'Questions?',
    text: 'Found a mistake or have a question? Open “Who made this” and use “Contact me”.',
    side: 'top',
    absolute: true,
  },
];

const MARKER_LABELS: Record<string, string> = {
  boxes: 'About the boxes on this step',
  math: 'About the math on this step',
  cards: 'About the ways to start',
  tray: 'About your group',
};

/** The tips of one step's tour, in order. Empty for a step the page does not have. */
export function tourFor(page: PageId, stepId: string): readonly Tip[] {
  const tool = toolOf(page);
  if ((MIDDLE_STEPS as readonly string[]).includes(stepId)) return middle(tool, stepId as MiddleStep);
  if (stepId === 'start') return START[tool];
  if (stepId === 'districts') return tool === 'combiner' ? DISTRICTS : [];
  if (stepId === 'result') return page === 'foundation_best_guess' ? [] : RESULT[tool];
  if (stepId === 'compare') return COMPARE;
  return [];
}

const MARKER_KEYS: Record<string, readonly string[]> = {
  start: ['cards'],
  districts: ['tray'],
  result: ['math'],
  compare: ['math'],
  students: ['boxes', 'math'],
  extra_weight: ['boxes', 'math'],
  sparse_small: ['boxes', 'math'],
  spending_town: ['boxes', 'math'],
  state_figure: ['boxes', 'math'],
};

/** The ? markers of one step. Each `key` is one of the step's tips. */
export function markersFor(page: PageId, stepId: string): readonly Marker[] {
  const tour = tourFor(page, stepId);
  const out: Marker[] = [];
  for (const key of MARKER_KEYS[stepId] ?? []) {
    const tip = tour.find((t) => t.key === key);
    if (tip !== undefined) out.push({ key, selector: tip.column ?? tip.selector, label: MARKER_LABELS[key] ?? key, tip });
  }
  return out;
}

const FORM_FIELDS = new Set(['INPUT', 'SELECT', 'TEXTAREA']);

/** The skip rule: a tip whose element is missing, hidden, empty or a form field is not shown. */
export function canShow(el: { offsetParent: unknown; textContent: string | null; tagName: string; position: string } | null): boolean {
  if (el === null) return false;
  if (FORM_FIELDS.has(el.tagName.toUpperCase())) return false;
  if (el.offsetParent === null && el.position !== 'fixed') return false;
  return (el.textContent ?? '').trim() !== '';
}
