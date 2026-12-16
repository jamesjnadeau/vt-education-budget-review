/**
 * What a Start card clears so that no loaded district is left behind: the
 * district picker, the "from <district> budget" notes, the "use suggestion"
 * checkboxes, the town picker for the appraisal ratio, and (when a district
 * was loaded) the boxes only a district fills. The tool's own memory of the
 * district (its plan, estimates and suggestions) is cleared in `model-tool.ts`,
 * which calls this for the page.
 */

/** The notes a district load writes next to the boxes. */
export const DISTRICT_NOTES: readonly string[] = [
  '[data-adm-source]',
  '[data-input-note]',
  '[data-spending-source]',
  '[data-act84-source]',
];

/** Extra lines a district load shows under a box; hidden when there is none. */
export const DISTRICT_LINES: readonly string[] = ['[data-adm-range]', '[data-adm-pair]', '[data-spending-suggestion]'];

/** Boxes a district load fills that are not count boxes (the Start cards set those). */
export const DISTRICT_ONLY_BOXES: readonly string[] = ['econ-prior', 'el-prior', 'act84-decrease'];

/** The parts of the page this reads and writes. */
export type ResetDocument = Pick<Document, 'getElementById' | 'querySelectorAll'>;

/**
 * Put the district parts of the form back to how the page starts. Returns
 * whether a district was loaded (picked) before.
 */
export function clearDistrictForm(doc: ResetDocument): boolean {
  const entity = doc.getElementById('load-entity') as HTMLSelectElement | null;
  const year = doc.getElementById('load-year') as HTMLSelectElement | null;
  const status = doc.getElementById('load-status');
  const town = doc.getElementById('cla-town') as HTMLSelectElement | null;
  const loaded = (entity?.value ?? '') !== '';
  if (entity) entity.value = '';
  // The year picker lists the loaded district's years after its "— none —" option.
  if (year) {
    year.length = 1;
    year.value = '';
  }
  if (status) status.textContent = '';
  if (town) {
    town.length = 0;
    town.hidden = true;
  }
  for (const note of doc.querySelectorAll<HTMLElement>(DISTRICT_NOTES.join(', '))) note.textContent = '';
  for (const line of doc.querySelectorAll<HTMLElement>(DISTRICT_LINES.join(', '))) {
    line.textContent = '';
    line.hidden = true;
  }
  for (const label of doc.querySelectorAll<HTMLElement>('[data-use-suggestion]')) {
    label.hidden = true;
    const check = label.querySelector('input');
    if (check) check.checked = false;
    const text = label.querySelector('span');
    if (text) text.textContent = '';
  }
  if (loaded) {
    for (const id of DISTRICT_ONLY_BOXES) {
      const box = doc.getElementById(id) as HTMLInputElement | null;
      if (box) box.value = '';
    }
  }
  return loaded;
}
