import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { COMBINER_CARD_LABELS } from './combiner-foundation.ts';
import { COMBINER_COMPARE_BOXES, COMBINER_STEPS } from './combiner-steps.ts';
import { COMBINER_SCHOOL_ROWS } from './small-school-rows-dom.ts';
import { madeRowBoxIds } from './small-school-rows-dom.test-support.ts';

/**
 * The Combine districts page's source text (CombinerWizardPage.astro, read as text, as
 * model-page-source.test.ts reads ModelWizardPage.astro): the nine panels, the ids the island
 * and the later steps hook onto, and what sits inside the one form. The built page is checked
 * at the end when `site/dist` has it.
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const COMPONENTS = join(HERE, '..', 'components');
const src = readFileSync(join(COMPONENTS, 'CombinerWizardPage.astro'), 'utf8');
const card = readFileSync(join(COMPONENTS, 'FoundationCard.astro'), 'utf8');
const BUILT = join(HERE, '..', '..', 'dist', 'combiner', 'index.html');

/** The ids the page had before the wizard (the old site/src/pages/combiner/index.astro). */
const OLD_IDS = [
  'combiner-act84', 'combiner-adm-scale', 'combiner-avg', 'combiner-density', 'combiner-density-note',
  'combiner-density-use', 'combiner-el', 'combiner-el-note', 'combiner-el-use', 'combiner-enrollment',
  'combiner-factor', 'combiner-form', 'combiner-grouping', 'combiner-grouping-status', 'combiner-link-notes',
  'combiner-picked', 'combiner-picked-heading', 'combiner-picker', 'combiner-poverty', 'combiner-poverty-note',
  'combiner-poverty-use', 'combiner-result', 'combiner-result-status', 'combiner-school', 'combiner-school-in',
  'combiner-school-list', 'combiner-share', 'combiner-share-status', 'combiner-state-placed', 'combiner-year',
];
/** The old picker's parts, which the wizard's steps 1 and 2 replace. */
const REMOVED = ['combiner-grouping', 'combiner-grouping-status', 'combiner-picked', 'combiner-picked-heading', 'combiner-picker'];
const KEPT = OLD_IDS.filter((id) => !REMOVED.includes(id));

/** The parts of steps 1 and 2 (and the step-9 card) that must not be in the form: typing in them must not rerun the result. */
const OUTSIDE_FORM = [
  'combiner-search', 'combiner-su-search', 'combiner-show-blocked', 'combiner-group-list', 'combiner-su-list',
  'combiner-district-list', 'combiner-tray',
  // The lower-limit switch and the holders it fills. (combiner-check-lower is not listed: it sits on Check,
  // which is a panel of the form; it is a plain paragraph, not a box, so it feeds no listener.)
  'combiner-lower-limits', 'combiner-lower-help', 'combiner-blocked-count', 'combiner-lower-notice',
  'combiner-lower-notice-card',
];
/** The lower-limit ids (phase 2): the switch on Start, the count in the show-blocked label, and the hidden holders. */
const LOWER_IDS = [...OUTSIDE_FORM.slice(-5), 'combiner-check-lower'];
/** The panels (steps 2 to 9) that each carry one hidden status line under the heading. */
const STATUS_STEPS = COMBINER_STEPS.slice(1).map((s) => s.id);
const STATUS_LINE = '<p class="field-help combiner-lower-status" data-lower-status hidden></p>';

/** Every `id="…"` in a text, repeats kept. */
const idsIn = (text: string): string[] => [...text.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1] as string);

/** The text from `<form id="combiner-form">` to its `</form>`. */
function formText(text: string): string {
  const start = text.indexOf('<form id="combiner-form">');
  expect(start, 'the combiner form').toBeGreaterThanOrEqual(0);
  const end = text.indexOf('</form>', start);
  expect(end, 'the end of the combiner form').toBeGreaterThan(start);
  return text.slice(start, end);
}

/** Each panel's text, from its `<section` to its `</section>`, by its data-step (panels hold no other section). */
function panels(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of text.matchAll(/<section\b[^>]*\bdata-wizard-panel\b[^>]*\bdata-step="([^"]+)"[^>]*>/g)) {
    const at = m.index ?? 0;
    out.set(m[1] as string, text.slice(at, text.indexOf('</section>', at)));
  }
  return out;
}

const STEP_IDS = COMBINER_STEPS.map((s) => s.id);
/** Small-school rows 2..10's three boxes each, row by row, by the naming rule. */
const ROW_BOXES_2_TO_10: readonly string[] = [2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap((n) => [
  `combiner-school-${n}`,
  `combiner-enrollment-${n}`,
  `combiner-school-in-${n}`,
]);
/** The boxes the page script makes from the page's row template (mounted on a fake document): rows 2..10, not in the markup. */
const MADE_ROW_BOXES: readonly string[] = madeRowBoxIds(src, COMBINER_SCHOOL_ROWS);
const inMarkup = (id: string): boolean => !MADE_ROW_BOXES.includes(id);
const STEP_BOXES = COMBINER_STEPS.flatMap((s) => s.boxes).filter(inMarkup);

describe('the combiner page source', () => {
  it('has nine panels, in the order of COMBINER_STEPS, each once', () => {
    expect(src.match(/\bdata-wizard-panel\b/g)).toHaveLength(9);
    const order = [...src.matchAll(/<section\b[^>]*\bdata-wizard-panel\b[^>]*\bdata-step="([^"]+)"/g)].map((m) => m[1]);
    expect(order).toEqual(STEP_IDS);
  });

  it('is the wizard root of the page "combiner"', () => {
    expect(src).toContain('<div class="wizard" data-wizard data-page="combiner">');
    // The page file passes the "About this tool" text (it holds the Funding & Taxes link).
    expect(src).toMatch(/<summary>About this tool<\/summary>\s*<slot name="intro" \/>/);
    for (const part of ['data-wizard-bar', 'data-wizard-stage', 'data-wizard-back', 'data-wizard-next', 'data-wizard-where']) {
      expect(src, part).toContain(part);
    }
  });

  it('takes each panel title and question from COMBINER_STEPS, never retyped', () => {
    expect(src).toMatch(/import \{[^}]*\bCOMBINER_STEPS\b[^}]*\} from '\.\.\/scripts\/combiner-steps\.ts';/);
    for (const [id, text] of panels(src)) {
      expect(text, id).toMatch(/<h2 tabindex="-1">\{[^}]+\.title\}<\/h2>/);
      expect(text, id).toMatch(/<p class="wizard-ask">\{[^}]+\.ask\}<\/p>/);
    }
  });

  it('has every box of the nine steps as an id, once', () => {
    expect(STEP_BOXES.length).toBeGreaterThan(0);
    // Rows 2..10 are made from the row template, so they are not also in the markup (else the script would make twins).
    expect(MADE_ROW_BOXES).toEqual(ROW_BOXES_2_TO_10);
    const ids = idsIn(src);
    for (const id of STEP_BOXES) expect(ids.filter((x) => x === id), id).toHaveLength(1);
    for (const id of MADE_ROW_BOXES) expect(ids, id).not.toContain(id);
    expect(COMBINER_STEPS.flatMap((s) => s.boxes).filter((id) => !inMarkup(id))).toEqual(ROW_BOXES_2_TO_10);
  });

  it('puts each step box on its own step', () => {
    const byStep = panels(src);
    for (const step of COMBINER_STEPS) {
      const panel = byStep.get(step.id) ?? '';
      for (const box of step.boxes.filter(inMarkup)) expect(idsIn(panel), `${box} on ${step.id}`).toContain(box);
      // The rows the script makes come from this panel's own template: rows 2..10 on the small-school step, none elsewhere.
      expect(madeRowBoxIds(panel, COMBINER_SCHOOL_ROWS), step.id).toEqual(step.boxes.filter((id) => !inMarkup(id)));
    }
  });

  it('keeps the 25 ids the old page had, once each, and none of the old picker', () => {
    expect(KEPT).toHaveLength(25);
    const ids = idsIn(src);
    for (const id of KEPT) expect(ids.filter((x) => x === id), id).toHaveLength(1);
    for (const gone of ['combiner-picker', 'combiner-grouping', 'combiner-picked']) expect(src, gone).not.toContain(gone);
  });

  it('has no id twice', () => {
    const ids = idsIn(src);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });

  it('keeps the search box, the pickers and the tray out of the form', () => {
    const form = formText(src);
    expect(form).not.toContain('id="combiner-search"');
    for (const id of OUTSIDE_FORM) {
      expect(idsIn(src), id).toContain(id);
      expect(idsIn(form), id).not.toContain(id);
    }
    expect(form).not.toContain('FoundationCard');
  });

  it('puts every step box in the form, or ties it to the form', () => {
    const form = idsIn(formText(src));
    // The rows the script makes are made inside the form, from the form's own template.
    expect(madeRowBoxIds(formText(src), COMBINER_SCHOOL_ROWS)).toEqual(ROW_BOXES_2_TO_10);
    for (const id of STEP_BOXES) {
      if (form.includes(id)) continue;
      // A box on a step outside the form (the year, on Start) belongs to the form by its form attribute.
      expect(src, id).toMatch(new RegExp(`<select id="${id}" form="combiner-form"`));
    }
  });

  it('has the hooks the later steps draw into', () => {
    const byStep = panels(src);
    for (const step of ['students', 'extra_weight', 'sparse_small', 'spending_town', 'state_figure']) {
      const text = byStep.get(step) ?? '';
      expect(text, step).toMatch(
        /<div class="wizard-cols">\s*<div class="wizard-boxes">[\s\S]*<div class="wizard-math" data-math="([a-z_]+)"><\/div>\s*<\/div>/,
      );
      expect(text, step).toContain(`data-math="${step}"`);
    }
    for (const step of ['spending_town', 'result', 'compare']) {
      expect(byStep.get(step), step).toContain(`<div class="wizard-tabs" data-tabs="${step}" hidden></div>`);
    }
    expect(byStep.get('result')).toContain('data-math="result"');
    const start = byStep.get('start') ?? '';
    for (const kind of ['group', 'su', 'own']) expect(start, kind).toContain(`data-start="${kind}"`);
    for (const id of ['combiner-group-list', 'combiner-su-search', 'combiner-su-list', 'combiner-year']) expect(idsIn(start), id).toContain(id);
    const districts = byStep.get('districts') ?? '';
    expect(districts).toContain('<input id="combiner-search" type="search"');
    expect(districts).toMatch(/<label[^>]*>\s*<input type="checkbox" id="combiner-show-blocked"/);
    for (const id of ['combiner-district-list', 'combiner-tray']) expect(idsIn(districts), id).toContain(id);
    expect(byStep.get('students')).toMatch(/id="combiner-check"[\s\S]*id="combiner-state-placed"/);
    const result = byStep.get('result') ?? '';
    for (const id of [
      'combiner-result', 'combiner-result-status', 'combiner-link-notes', 'combiner-share', 'combiner-share-status',
      'combiner-town-picker', 'combiner-towns', 'combiner-left-out',
    ]) {
      expect(idsIn(result), id).toContain(id);
    }
    expect(result).toMatch(/<details id="combiner-town-picker"[^>]*>\s*<summary>Which towns do you want to see\?<\/summary>/);
    expect(result).toContain('<p id="combiner-left-out" hidden></p>');
    expect(byStep.get('compare')).toContain('<p id="combiner-left-out-card" hidden></p>');
  });

  it('says "Pick at least two districts that can be combined." in the tray', () => {
    const tray = src.slice(src.indexOf('id="combiner-tray"'));
    expect(tray.slice(0, tray.indexOf('</div>'))).toContain('Pick at least two districts that can be combined.');
  });

  it('says why Next did not move in a status line beside Next, in the wizard foot', () => {
    const foot = src.slice(src.indexOf('<div class="wizard-foot">'));
    const footText = foot.slice(0, foot.indexOf('</div>'));
    expect(footText).toMatch(/<p id="combiner-next-note" class="combiner-next-note" role="status"><\/p>\s*<button type="button" class="wizard-next" data-wizard-next>/);
  });

  it('has a place for the link notes on the Check step as well as on Result', () => {
    const students = panels(src).get('students') ?? '';
    expect(students).toMatch(/id="combiner-check"[\s\S]*<div id="combiner-check-link-notes"><\/div>[\s\S]*id="combiner-state-placed"/);
    expect(idsIn(panels(src).get('result') ?? '')).toContain('combiner-link-notes');
  });

  it('keeps the sign-off sentence word for word (a public statement; only its owner may change it), on Result', () => {
    // Reworded 2026-12-19 at the owner's direction: fy2026.yaml is status: verified,
    // all 27 entries countersigned by James Nadeau (2026-11-25). The old sentence said
    // "A person has not yet signed off on that check."
    const SIGN_OFF =
      "The law's numbers this page uses for FY2026 were checked against the text of the law. A person signed off on that check on November 25, 2026.";
    const flat = (text: string) => text.replace(/\s+/g, ' ');
    expect(flat(src).split(SIGN_OFF)).toHaveLength(2);
    expect(flat(panels(src).get('result') ?? '')).toContain(SIGN_OFF);
  });

  it('warns that the math does not match every published rate, with no hand-written count of districts', () => {
    // A count here ("47 of the 97") went stale once the Act 127 transition was built (86 of 97 now
    // match; docs/act-127-transition.md). A count may come back only from a computed join (follow-ups).
    const WARNING =
      "This page's math does not match the rate the State published for every district, so do not compare the " +
      '“if combined” rate with the published rate. The table does not show the published rate beside it for that reason.';
    const flat = (text: string) => text.replace(/\s+/g, ' ');
    const result = flat(panels(src).get('result') ?? '');
    expect(result).toContain(WARNING);
    const notice = result.slice(result.indexOf('Read this before you use the numbers'), result.indexOf('</div>', result.indexOf('Read this before')));
    expect(notice).not.toMatch(/\d+ of (the )?\d+/);
    expect(notice).not.toMatch(/\b(47|97)\b/);
  });

  it('starts the density box from the State’s figure, measured including lake water', () => {
    const flat = (text: string) => text.replace(/\s+/g, ' ');
    const HELP =
      'How spread out people are (the law calls this sparsity), for the combined district. It starts from the State’s ' +
      'figure for the towns you picked, measured the way the Agency of Education does, including lake water. You can change it.';
    expect(flat(src)).toContain(HELP);
    expect(src).toContain('<button type="button" id="combiner-density-use" class="combiner-remove" hidden>Use the State’s figure</button>');
    expect(src).not.toContain('Census figure');
    expect(src).not.toMatch(/land area only/i);
    // The island fills the box from the State's figure, never from the Census one /model/ keeps (Q45).
    const island = readFileSync(join(HERE, 'combiner-tool.ts'), 'utf8');
    expect(island).toMatch(/\bstateDensity\(/);
    expect(island).toMatch(/\bstateDensityText\(/);
    expect(island).not.toMatch(/\bcombinedDensity(Text)?\b/);
  });

  it('starts the Act 84 box at the picks’ largest cut, citing Act 84 Sec. 3(g)(1) as Act 183 Sec. 17 added it (owner, PR #172, 2026-12-20)', () => {
    const flat = (text: string) => text.replace(/\s+/g, ' ');
    const HELP =
      'Act 84 of 2024 gives some districts a short-term cut in their tax rate. The cut shrinks each year until 2029. ' +
      'For “today,” each district’s own cut is used. The law says a combined district gets the largest cut any of its ' +
      'districts had (Act 84, Sec. 3(g)(1), added by Act 183 of 2024, Sec. 17). So this box starts at the largest FY2025 ' +
      'cut of the districts you picked, and follows your picks until you type in it. Enter it in dollars per $100 of ' +
      'property value (13 cents is 0.13).';
    expect(flat(src)).toContain(HELP);
    expect(src).not.toContain('No one has said');
    expect(src).toContain('<small id="combiner-act84-note" class="field-help"></small>');
    expect(src).toContain('<button type="button" id="combiner-act84-use" class="combiner-remove" hidden>Use the largest cut</button>');
    const island = readFileSync(join(HERE, 'combiner-tool.ts'), 'utf8');
    // The box follows the picks until the visitor types or a link carries a figure, like the density box.
    expect(island).toContain("const DEFAULTS = { factor: '1' } as const;");
    expect(island).toMatch(/\bpooledAct84Start\(readyNow\(\), data\)/);
    expect(island).toMatch(/\bpooledAct84Text\(readyNow\(\), data\)/);
    expect(island).toContain("if (state.act84 !== '') act84Touched = true;");
    expect(island).toMatch(/act84Input\?\.addEventListener\('input', \(\) => \{\s*act84Touched = true;/);
    expect(island).toMatch(/act84Use\?\.addEventListener\('click', \(\) => \{\s*act84Touched = false;/);
    // A link's figure is listed only when it is not the start for its picks.
    expect(island).toMatch(/linkFigureNote\([\s\S]{0,300}pooledAct84Start\(readyNow\(\), data\)\.value,?\s*\)/);
  });

  it('says beside the count source on Result that the State’s weighted counts include its counting mistake, linking /ltwadm-error/', () => {
    const island = readFileSync(join(HERE, 'combiner-tool.ts'), 'utf8');
    expect(island).toContain('if (countMistakeLine(outcome.members.map((m) => m.entity), data)) parts.push(countMistakeParagraph());');
    // After the count source line, and through the site's base path.
    expect(island.indexOf('countMistakeParagraph());')).toBeGreaterThan(island.indexOf("'field-help combiner-count-source', countSource"));
    expect(island).toContain("const SITE_BASE = import.meta.env.BASE_URL.replace(/\\/$/, '');");
    expect(island).toContain('link.href = `${SITE_BASE}${COUNT_MISTAKE_PATH}`;');
  });

  it('glosses the common level of appraisal where the Start step first names it', () => {
    expect(panels(src).get('start')?.replace(/\s+/g, ' ')).toContain(
      "common level of appraisal (how close the town's listed property values are to what homes really sell for)",
    );
  });

  it('shows the "Why are some boxes blank?" fold on the three student steps only', () => {
    const byStep = panels(src);
    for (const [id, text] of byStep) {
      const shown = ['students', 'extra_weight', 'sparse_small'].includes(id);
      expect(text.includes('<summary>Why are some boxes blank?</summary>'), id).toBe(shown);
    }
    // The warning that the rate does not match the State's goes on Result.
    expect(byStep.get('result')).toContain("This page's math does not match the rate the State published");
  });

  it('gives the real reason in the "Why are some boxes blank?" fold: a missing figure, not an unpublished density', () => {
    // Was: "It cannot show the rate today, or the change, yet. The State does not publish each district's own
    // population density. ..." Members carry AOE's weighted amounts now (plan 2026-12-19-combiner-rate-today, P2).
    const flat = (text: string) => text.replace(/\s+/g, ' ');
    const page = flat(src);
    const WHY = [
      'A combined district does not exist yet, so the State has not published its figures. This page starts each box ' +
        'from what the State publishes for each district and town. The Agency of Education (AOE) publishes each ' +
        'district’s weighted student counts, so the boxes for students from lower-income homes, English learners and ' +
        'small schools are not shown. How spread out people are starts from the State’s town figures.',
      'A box is blank only when a figure is missing for a district or town you picked, and the result names what is ' +
        'missing. For a district without AOE’s counts, the page can offer a labeled estimate (tick “Use estimate”). You ' +
        'can type your own number in any box. A typed number is not a published figure, and the result depends heavily on it.',
    ];
    for (const p of WHY) expect(page).toContain(p);
    expect(page).not.toMatch(/does not publish each district's own population density/);
    expect(page).not.toMatch(/cannot show the rate today/i);
  });
});

describe('the lower-limit switch, status lines and notice holders', () => {
  it('wraps the switch so the island can hide it', () => {
    expect(src).toMatch(
      /<div id="combiner-lower-switch">\s*<label class="combiner-switch">[\s\S]*?id="combiner-lower-limits"[\s\S]*?<\/label>\s*<p id="combiner-lower-help"[^>]*>[^<]*<\/p>\s*<\/div>/,
    );
    const tool = readFileSync(join(HERE, 'combiner-tool.ts'), 'utf8');
    expect(tool).toMatch(/byId<HTMLElement>\('combiner-lower-switch'\)/);
    expect(tool).toMatch(/lowerLimitAvailable\(data\)/);
  });

  it('no longer names Slate Valley as blocked', () => {
    expect(src).not.toMatch(/Slate Valley/);
    expect(src).toContain('If a district in a group can\'t be combined, the page says why.');
  });

  it('has the State-placed box in a fieldset the island can hide, and the line that takes its place', () => {
    expect(src).toMatch(/<fieldset class="field-group" id="combiner-state-placed-group">\s*<legend>State-placed students<\/legend>/);
    expect(src).toMatch(
      /<p id="combiner-state-placed-included" class="field-help" hidden>State-placed students are already in these counts, so there is no box for them here\.<\/p>/,
    );
  });

  it('wraps the poverty, EL and small-school fieldsets so the island can hide them, with their replacement lines', () => {
    const flat = (text: string) => text.replace(/\s+/g, ' ');
    const byStep = panels(src);
    const weights = flat(byStep.get('extra_weight') ?? '');
    expect(weights).toContain(
      '<p id="combiner-counts-included" class="field-help" hidden>Students from lower-income homes and English learners are already counted, ' +
        'from the Agency of Education (AOE) FY2026 weighting file, so there are no boxes for them here.</p>',
    );
    expect(weights).toMatch(/<fieldset class="field-group" id="combiner-counts-group"> <legend>Figures the State does not publish<\/legend>[\s\S]*id="combiner-poverty"[\s\S]*id="combiner-el"[\s\S]*<\/fieldset>/);
    const sparse = flat(byStep.get('sparse_small') ?? '');
    expect(sparse).toContain(
      '<p id="combiner-school-included" class="field-help" hidden>Small schools are already counted in the State’s figures for each district. ' +
        'The combined district keeps that extra weight only if it has 55 or fewer people per square mile.</p>',
    );
    expect(sparse).toMatch(
      /<fieldset class="field-group" id="combiner-school-group"> <legend>Small schools \(optional\)<\/legend>[\s\S]*id="combiner-school"[\s\S]*id="combiner-school-in"[\s\S]*id="combiner-school-rows"[\s\S]*id="combiner-school-row-template"[\s\S]*<\/fieldset>/,
    );
    // The island hides them, as it hides the State-placed box, from allPublishedWeights.
    const tool = readFileSync(join(HERE, 'combiner-tool.ts'), 'utf8');
    for (const id of ['combiner-counts-group', 'combiner-counts-included', 'combiner-school-group', 'combiner-school-included']) {
      expect(tool, id).toContain(`byId<HTMLElement>('${id}')`);
    }
    expect(tool).toMatch(/allPublishedWeights\(/);
  });

  it('has each new id once', () => {
    const ids = idsIn(src);
    expect(LOWER_IDS).toHaveLength(6);
    for (const id of LOWER_IDS) expect(ids.filter((x) => x === id), id).toHaveLength(1);
  });

  it('puts the switch outside the form and outside every step’s boxes, off, with its words from COPY', () => {
    expect(idsIn(formText(src))).not.toContain('combiner-lower-limits');
    expect(STEP_BOXES).not.toContain('combiner-lower-limits');
    expect(src).toMatch(/import \{[^}]*\bCOPY\b[^}]*\} from '\.\.\/scripts\/combiner-lower-limit\.ts';/);
    expect(src).toMatch(
      /<label class="combiner-switch">\s*<input type="checkbox" id="combiner-lower-limits"(?![^>]*\schecked)[^>]*\/>\s*\{COPY\.switchLabel\}\s*<\/label>/,
    );
    expect(src).toMatch(/<p id="combiner-lower-help" class="field-help">\{COPY\.switchHelp\}<\/p>/);
    expect(panels(src).get('start')).toContain('id="combiner-lower-limits"');
  });

  it('draws the blocked number in a span of its own, in the show-blocked label, from blockedCount', () => {
    expect(src).toMatch(/import \{[^}]*\bblockedCount\b[^}]*\} from '\.\.\/scripts\/combiner-groups\.ts';/);
    expect(src).toMatch(
      /<label[^>]*>\s*<input type="checkbox" id="combiner-show-blocked" \/> Also show the <span id="combiner-blocked-count">\{[^}]+\}<\/span> districts that can't be combined yet<\/label>/,
    );
  });

  it('has the not-listed line holder on step 2', () => {
    expect(src).toMatch(/import \{[^}]*\bnotListedLine\b[^}]*\} from '\.\.\/scripts\/combiner-groups\.ts';/);
    const districts = panels(src).get('districts') ?? '';
    expect(districts).toMatch(/<p id="combiner-not-listed" class="field-help"(?: hidden=\{[^}]+\})?>\{[^}]+\}<\/p>/);
    expect(idsIn(src).filter((id) => id === 'combiner-not-listed')).toHaveLength(1);
    // Under the picker's help, above the list.
    expect(districts.indexOf('id="combiner-not-listed"')).toBeGreaterThan(districts.indexOf('id="combiner-show-blocked"'));
    expect(districts.indexOf('id="combiner-not-listed"')).toBeLessThan(districts.indexOf('id="combiner-district-list"'));
    expect(idsIn(formText(src))).not.toContain('combiner-not-listed');
  });

  it('town table: names every district of a town all its districts join, says why its rate today is blank (Q30)', () => {
    const tool = readFileSync(join(HERE, 'combiner-tool.ts'), 'utf8');
    const render = tool.slice(tool.indexOf('function renderTowns('), tool.indexOf('function renderRegister('));
    expect(render).toMatch(/tr\.append\(el\('td', undefined, districtTodayText\(row, data\)\)\)/);
    expect(render).not.toMatch(/nameOf\(row\.district, data\)/);
    expect(render).toMatch(/const sharedToday = sharedTodayLine\(shown, data\);/);
    expect(render).toMatch(/if \(row\.todayNote !== undefined\) todayCell\.append\(why\(row\.todayNote\)\)/);
    // Its Change cell says "not worked out" with the same note, as the report and CSV do (P2 of the rate-today plan).
    expect(render).toMatch(/const changeWhy = row\.todayNote \?\? row\.notComputable;/);
    expect(render).toMatch(/if \(row\.direction === null && changeWhy\) change\.append\(why\(changeWhy\)\)/);
    // The shared-town line sits above the table, after the "Showing" line.
    expect(render.indexOf('sharedTodayLine(')).toBeGreaterThan(render.indexOf('view.showing'));
    expect(render.indexOf('sharedTodayLine(')).toBeLessThan(render.indexOf("el('table', 'combiner-towns')"));
    const math = tool.slice(tool.indexOf('function rowMath('), tool.indexOf('function plainWalkthrough('));
    expect(math).toMatch(/row\.todayNote \?\? row\.notComputable/);
    expect(math).toMatch(/districtTodayText\(row, data\)/);
  });

  it('wraps the show-blocked box so it can hide while every listed district can be combined', () => {
    expect(src).toMatch(
      /<div id="combiner-show-blocked-wrap" hidden=\{blockedNow === 0\}>\s*<label class="combiner-switch">\s*<input type="checkbox" id="combiner-show-blocked" \/>[\s\S]*?<\/label>\s*<p class="field-help">[^<]*<\/p>\s*<\/div>/,
    );
    const tool = readFileSync(join(HERE, 'combiner-tool.ts'), 'utf8');
    expect(tool).toMatch(/byId<HTMLElement>\('combiner-show-blocked-wrap'\)/);
  });

  it('holds the notices and the Check line hidden, in the places they are drawn', () => {
    const byStep = panels(src);
    expect(src).toMatch(/id="combiner-lower-notice"[^>]*\shidden(?=[\s>])/);
    expect(src).toMatch(/id="combiner-lower-notice-card"[^>]*\shidden(?=[\s>])/);
    expect(src).toMatch(/id="combiner-check-lower"[^>]*\shidden(?=[\s>])/);
    // The Result notice sits above the result table; the card's, in step 9; the Check line, on Check.
    const result = byStep.get('result') ?? '';
    expect(result.indexOf('id="combiner-lower-notice"')).toBeGreaterThan(0);
    expect(result.indexOf('id="combiner-lower-notice"')).toBeLessThan(result.indexOf('id="combiner-towns"'));
    expect(byStep.get('compare')).toContain('id="combiner-lower-notice-card"');
    expect(byStep.get('students')).toContain('id="combiner-check-lower"');
  });

  it('keeps the notices out of the form unless they sit on a form panel (only the Check line does)', () => {
    const form = idsIn(formText(src));
    for (const id of ['combiner-lower-notice', 'combiner-lower-notice-card']) expect(form, id).not.toContain(id);
  });

  it('has one hidden status line right after the heading of each of steps 2 to 9, and none on Start', () => {
    const byStep = panels(src);
    expect(STATUS_STEPS).toHaveLength(8);
    expect(src.match(/data-lower-status/g)).toHaveLength(8);
    for (const id of STATUS_STEPS) {
      const text = byStep.get(id) ?? '';
      expect(text.split(STATUS_LINE), id).toHaveLength(2);
      expect(text, id).toMatch(new RegExp(`</h2>\\s*${STATUS_LINE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    }
    expect(byStep.get('start')).not.toContain('data-lower-status');
  });

  it('keeps the island’s count mode in one place: every call passes it, and only setMode writes it', () => {
    const tool = readFileSync(join(HERE, 'combiner-tool.ts'), 'utf8');
    /** The text between the parentheses of the call that opens at `open`, split at top-level commas. */
    const argsAt = (text: string, open: number): string[] => {
      const args: string[] = [];
      let depth = 0;
      let from = open + 1;
      for (let i = open; i < text.length; i += 1) {
        const c = text[i] as string;
        if ('([{'.includes(c)) depth += 1;
        else if (')]}'.includes(c)) {
          depth -= 1;
          if (depth === 0) {
            // A trailing comma (prettier's) is not another argument.
            if (text.slice(from, i).trim() !== '') args.push(text.slice(from, i));
            return args;
          }
        } else if (c === ',' && depth === 1) {
          args.push(text.slice(from, i));
          from = i + 1;
        }
      }
      throw new Error('an unclosed call');
    };
    /** Every call of `name` in the island (not a declaration or a method; a spread `...name(` counts): its arguments. */
    const callsOf = (name: string): string[][] =>
      [...tool.matchAll(new RegExp(`(?<!\\w)(?<![^.]\\.)${name}\\(`, 'g'))]
        .filter((m) => !/\bfunction\s+$/.test(tool.slice(0, m.index)))
        .map((m) => argsAt(tool, (m.index ?? 0) + name.length));

    // The mode is the last argument of each of these, and the number of arguments each takes with it.
    const WITH_MODE: Record<string, number> = {
      readyPicks: 3, groupRows: 2, suRows: 3, districtRows: 2, checkSummary: 3, leftOutLine: 5,
      clampOpeningStep: 4, canLeaveDistricts: 3, togglePick: 4, admScale: 3,
    };
    for (const [name, count] of Object.entries(WITH_MODE)) {
      const calls = callsOf(name);
      expect(calls.length, `${name} is called`).toBeGreaterThan(0);
      for (const args of calls) {
        expect(args, `${name}(${args.join(',').replace(/\s+/g, ' ')})`).toHaveLength(count);
        expect(args[count - 1], `${name}'s last argument`).toMatch(/\bmode\b/);
      }
    }
    expect(tool).not.toMatch(/readyPicks\(picked, data\)/);
    expect(tool).not.toMatch(/groupRows\(data\)/);

    // readState adds `lowerLimits` only in a line that tests the mode.
    const at = tool.indexOf('function readState()');
    expect(at, 'readState').toBeGreaterThan(0);
    const body = tool.slice(at, tool.indexOf('\n  }\n', at));
    const lowerLines = body.split('\n').filter((line) => /\blowerLimits\b/.test(line));
    expect(lowerLines.length, 'readState sets lowerLimits').toBeGreaterThan(0);
    for (const line of lowerLines) expect(line, 'lowerLimits only when the mode is on').toMatch(/mode === 'lower_limits'/);

    // The one write to `mode` is inside setMode.
    const writes = [...tool.matchAll(/(?<![.\w])mode\s*=(?![=>])/g)];
    expect(writes, 'writes to mode').toHaveLength(1);
    const setAt = tool.indexOf('const setMode =');
    expect(setAt, 'setMode').toBeGreaterThan(0);
    const setEnd = tool.indexOf('\n  };\n', setAt);
    expect(writes[0]?.index).toBeGreaterThan(setAt);
    expect(writes[0]?.index).toBeLessThan(setEnd);
  });

  it('wires the notices: renderResult and drawStep9 fill their holders from lowerNotice, renderCheck draws the Check lines and the fold sentence', () => {
    const tool = readFileSync(join(HERE, 'combiner-tool.ts'), 'utf8');
    /** The body of the island's inner function `name`: from its signature to the first line that closes it at two spaces. */
    const bodyOf = (name: string): string => {
      const at = tool.indexOf(`  function ${name}(`);
      expect(at, name).toBeGreaterThan(0);
      return tool.slice(at, tool.indexOf('\n  }\n', at));
    };
    const result = bodyOf('renderResult');
    expect(result, 'renderResult').toContain('lowerNotice(');
    expect(result, 'renderResult').toContain('combiner-lower-notice');
    expect(result, 'renderResult').not.toContain('combiner-lower-notice-card');
    const step9 = bodyOf('drawStep9');
    expect(step9, 'drawStep9').toContain('combiner-lower-notice-card');
    expect(step9, 'drawStep9').toContain('lowerNotice(');
    const check = bodyOf('renderCheck');
    expect(check, 'renderCheck').toContain('combiner-check-lower');
    expect(check, 'renderCheck').toContain('COPY.meaningMore');
    expect(check, 'renderCheck').toContain('COPY.tag');
    // The holders are filled with textContent (through el and placeLowerNotice), never innerHTML.
    const place = tool.slice(tool.indexOf('function placeLowerNotice('), tool.indexOf('\n}\n', tool.indexOf('function placeLowerNotice(')));
    for (const [name, text] of [['renderResult', result], ['drawStep9', step9], ['renderCheck', check], ['placeLowerNotice', place]] as const) {
      expect(text, name).not.toMatch(/innerHTML/);
    }
  });
});

describe.skipIf(!existsSync(BUILT))('the built combiner page: legal terms', () => {
  const html = existsSync(BUILT) ? readFileSync(BUILT, 'utf8') : '';

  it('glosses each legal term in brackets at its first visible use (a fold that starts closed shows only its summary)', () => {
    const text = visibleText(html).toLowerCase();
    for (const term of ['supervisory union', 'average daily membership', 'common level of appraisal', 'state-placed', 'act 84']) {
      const at = text.indexOf(term);
      expect(at, term).toBeGreaterThanOrEqual(0);
      // The gloss opens right after the term ("State-placed students (…").
      expect(text.slice(at + term.length, at + term.length + 12), `${term}: ${text.slice(at - 60, at + 80)}`).toMatch(
        /^(?: students)? \(/,
      );
    }
  });
});

/**
 * A built page's text as a reader sees it before opening anything, in reading order: inside `<main>`,
 * without scripts, styles, comments and elements marked `hidden`; of a `<details>` without `open`,
 * only its `<summary>`.
 */
function visibleText(page: string): string {
  let body = page.slice(page.indexOf('<main'), page.lastIndexOf('</main>'));
  body = body.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '');
  /** `text` with the element opening at `start` replaced by `keep` of its markup. */
  const replaceElement = (text: string, start: number, tag: string, keep: (inner: string) => string): string => {
    const re = new RegExp(`<${tag}\\b|</${tag}>`, 'g');
    re.lastIndex = start;
    let depth = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      depth += m[0].startsWith('</') ? -1 : 1;
      if (depth === 0) return text.slice(0, start) + keep(text.slice(start, m.index + m[0].length)) + text.slice(m.index + m[0].length);
    }
    throw new Error(`no </${tag}> for the <${tag}> at ${start}`);
  };
  for (let m = /<(\w+)\b[^>]*\shidden(?=[\s>=])[^>]*>/.exec(body); m; m = /<(\w+)\b[^>]*\shidden(?=[\s>=])[^>]*>/.exec(body)) {
    const tag = m[1] as string;
    body = tag === 'input' ? body.slice(0, m.index) + body.slice(m.index + m[0].length) : replaceElement(body, m.index, tag, () => ' ');
  }
  for (let m = /<details\b(?![^>]*\sopen\b)[^>]*>/.exec(body); m; m = /<details\b(?![^>]*\sopen\b)[^>]*>/.exec(body)) {
    body = replaceElement(body, m.index, 'details', (inner) => ` ${/<summary>([\s\S]*?)<\/summary>/.exec(inner)?.[1] ?? ''} `);
  }
  return body
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
}

describe('the step-9 card on the combiner page', () => {
  const compare = panels(src).get('compare') ?? '';

  it('is the shared FoundationCard, with the combiner ids and words', () => {
    expect(src).toContain("import FoundationCard from './FoundationCard.astro';");
    const use = compare.slice(compare.indexOf('<FoundationCard'));
    const open = use.slice(0, use.indexOf('>') + 1);
    expect(open).toContain('id="combiner-foundation-card"');
    expect(COMBINER_COMPARE_BOXES).toEqual(['combiner-fy2025', 'combiner-frate', 'combiner-fyield']);
    const [fy2025, rate, yld] = COMBINER_COMPARE_BOXES;
    expect(open).toContain(`fy2025Id="${fy2025}"`);
    expect(open).toContain(`rateId="${rate}"`);
    expect(open).toContain(`yieldId="${yld}"`);
    expect(open).toContain('yearId="combiner-foundation-year"');
    // The two rate labels are the card model's own combiner words, so the markup and the card agree.
    expect(open).toContain('todayLabel={COMBINER_CARD_LABELS.todayRate}');
    expect(open).toContain('foundationLabel={COMBINER_CARD_LABELS.foundationRate}');
    expect(COMBINER_CARD_LABELS.todayRate).toBe('Rate if combined, under today’s rules');
    expect(COMBINER_CARD_LABELS.foundationRate).toBe('Rate if combined, under the new formula, an assumption');
    expect(open).not.toMatch(/\bYour\b/);
  });

  it('draws each id it is given as an element id, and holds the compare math box', () => {
    for (const prop of ['id', 'fy2025Id', 'rateId', 'yieldId', 'yearId']) expect(card, prop).toContain(` id={${prop}}`);
    expect(card).toContain('<div class="wizard-math" data-math="compare"></div>');
  });
});

describe.skipIf(!existsSync(BUILT))('the built combiner page', () => {
  const html = existsSync(BUILT) ? readFileSync(BUILT, 'utf8') : '';
  /** Undo the escapes Astro writes into text. */
  const plain = (text: string) =>
    text.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

  it('has every step box and every card box as an element id, once', () => {
    const ids = idsIn(html);
    for (const id of [...STEP_BOXES, ...COMBINER_COMPARE_BOXES, 'combiner-foundation-card', 'combiner-foundation-year', ...KEPT]) {
      expect(ids.filter((x) => x === id), id).toHaveLength(1);
    }
    // Rows 2..10 are made from the built page's own template, and are not in its markup.
    expect(madeRowBoxIds(html, COMBINER_SCHOOL_ROWS)).toEqual(ROW_BOXES_2_TO_10);
    for (const id of ROW_BOXES_2_TO_10) expect(ids, id).not.toContain(id);
  });

  it('shows each step title and question from COMBINER_STEPS', () => {
    const byStep = panels(html);
    expect([...byStep.keys()]).toEqual(STEP_IDS);
    for (const step of COMBINER_STEPS) {
      const text = byStep.get(step.id) ?? '';
      expect(plain(/<h2 tabindex="-1">([^<]*)<\/h2>/.exec(text)?.[1] ?? ''), step.id).toBe(step.title);
      expect(plain(/<p class="wizard-ask">([^<]*)<\/p>/.exec(text)?.[1] ?? ''), step.id).toBe(step.ask);
    }
  });

  it('keeps the search box and the card out of the form', () => {
    const form = formText(html);
    for (const id of [...OUTSIDE_FORM, 'combiner-foundation-card', ...COMBINER_COMPARE_BOXES]) expect(idsIn(form), id).not.toContain(id);
  });

  it('labels the card rates "if combined", never "your" rate', () => {
    const cardHtml = html.slice(html.indexOf('<div id="combiner-foundation-card"'));
    const labels = [...cardHtml.matchAll(/<dt>([^<]*)<\/dt>/g)].map((m) => plain(m[1] as string));
    expect(labels.slice(0, 2)).toEqual([COMBINER_CARD_LABELS.todayRate, COMBINER_CARD_LABELS.foundationRate]);
    expect(cardHtml.slice(0, cardHtml.indexOf('</table>'))).not.toMatch(/\bYour\b/);
  });
});

describe('the pooled Act 84 box (Act 84 Sec. 3(g)(1))', () => {
  it('is not called an assumption: its legend says the law gives the start, and the help cites the section', () => {
    const legend = /<legend>(Act 84 decrease[^<]*)<\/legend>/.exec(src)?.[1] ?? '';
    expect(legend).toBe('Act 84 decrease (starts where the law puts it; you can change it)');
    expect(src).toContain('Act 84, Sec. 3(g)(1), added by Act 183 of 2024');
  });
});

