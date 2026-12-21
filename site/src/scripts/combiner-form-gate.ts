/**
 * Keeps a typed box from running the engine twice (follow-up "A typed box recomputes twice"). A box fires `input` on
 * every keystroke and `change` when the visitor leaves it; the `change` brings no new value, so the page skips it when
 * the form still holds what the last run read. A control that fires only `change` has new values and still runs.
 */

/** The parts of a form control the gate reads (an `HTMLInputElement` or `HTMLSelectElement` has them). */
export interface FormControl {
  readonly type?: string;
  readonly value?: string;
  readonly checked?: boolean;
}

/** One string for what the form holds: each control's value, and its tick when it is a checkbox or radio. */
export function formSignature(controls: Iterable<FormControl>): string {
  const parts: string[] = [];
  for (const c of controls) {
    const ticked = c.type === 'checkbox' || c.type === 'radio';
    parts.push(ticked ? `${c.checked === true ? '1' : '0'}:${c.value ?? ''}` : (c.value ?? ''));
  }
  return JSON.stringify(parts);
}

export function createChangeGate(): { ran(signature: string): void; changeNeedsRun(signature: string): boolean } {
  let last: string | null = null;
  return {
    /** Records what the form held when the engine last ran. */
    ran(signature) {
      last = signature;
    },
    /** True unless the form still holds what the last run read. */
    changeNeedsRun(signature) {
      return last === null || signature !== last;
    },
  };
}
