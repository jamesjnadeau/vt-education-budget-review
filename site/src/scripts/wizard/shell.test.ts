// The real shell.ts on a small fake DOM: vitest runs in node here, with no jsdom or happy-dom,
// so this fake carries only what the shell touches (classes, data attributes, listeners, focus).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { initWizard, WIZARD_STEP_EVENT, type Wizard, type WizardOptions, type WizardStepDetail } from './shell.ts';
import { WIZARD_STEPS } from './steps.ts';

class FakeClassList {
  private readonly names = new Set<string>();
  add(...names: string[]): void {
    for (const n of names) this.names.add(n);
  }
  remove(...names: string[]): void {
    for (const n of names) this.names.delete(n);
  }
  toggle(name: string, on?: boolean): boolean {
    const want = on ?? !this.names.has(name);
    if (want) this.names.add(name);
    else this.names.delete(name);
    return want;
  }
  contains(name: string): boolean {
    return this.names.has(name);
  }
}

type Listener = (e: { target: unknown }) => void;

class FakeEl {
  readonly classList = new FakeClassList();
  readonly dataset: Record<string, string> = {};
  readonly children: FakeEl[] = [];
  readonly attrs: Record<string, string>;
  private readonly listeners: Record<string, Listener[]> = {};
  inert = false;
  disabled = false;
  hidden = false;
  textContent = '';
  scrollTop = 0;
  type = '';
  readonly scrolls: ScrollIntoViewOptions[] = [];

  constructor(
    readonly tag: string,
    attrs: Record<string, string> = {},
  ) {
    this.attrs = { ...attrs };
  }
  set className(v: string) {
    this.classList.add(...v.split(' '));
  }
  setAttribute(k: string, v: string): void {
    this.attrs[k] = v;
  }
  removeAttribute(k: string): void {
    delete this.attrs[k];
  }
  getAttribute(k: string): string | null {
    return this.attrs[k] ?? null;
  }
  append(...kids: FakeEl[]): void {
    this.children.push(...kids);
  }
  replaceChildren(...kids: FakeEl[]): void {
    this.children.length = 0;
    this.append(...kids);
  }
  addEventListener(type: string, f: Listener): void {
    (this.listeners[type] ??= []).push(f);
  }
  removeEventListener(type: string, f: Listener): void {
    this.listeners[type] = (this.listeners[type] ?? []).filter((x) => x !== f);
  }
  dispatch(type: string): void {
    for (const f of [...(this.listeners[type] ?? [])]) f({ target: this });
  }
  /** A DOM event: calls the listeners registered for `e.type`. */
  dispatchEvent(e: { type: string }): boolean {
    for (const f of [...(this.listeners[e.type] ?? [])]) f(e as unknown as { target: unknown });
    return true;
  }
  /** A click as a browser does it: a disabled button gets none. */
  click(): void {
    if (!this.disabled) this.dispatch('click');
  }
  focus(): void {
    fakeDocument.activeElement = this;
  }
  scrollIntoView(options: ScrollIntoViewOptions): void {
    this.scrolls.push(options);
  }
  private all(): FakeEl[] {
    return [this, ...this.children.flatMap((c) => c.all())];
  }
  private matches(selector: string): boolean {
    const attr = /^\[([a-z-]+)\]$/.exec(selector);
    return attr ? attr[1]! in this.attrs : this.tag === selector;
  }
  querySelector(selector: string): FakeEl | null {
    return this.all().slice(1).find((e) => e.matches(selector)) ?? null;
  }
  querySelectorAll(selector: string): FakeEl[] {
    const direct = selector.startsWith(':scope > ');
    const plain = selector.replace(':scope > ', '');
    return (direct ? this.children : this.all().slice(1)).filter((e) => e.matches(plain));
  }
}

const fakeDocument = {
  hidden: false,
  activeElement: null as FakeEl | null,
  listeners: {} as Record<string, (() => void)[]>,
  createElement: (tag: string) => new FakeEl(tag),
  addEventListener(type: string, f: () => void) {
    (this.listeners[type] ??= []).push(f);
  },
};

let reducedMotion = false;

beforeEach(() => {
  vi.useFakeTimers();
  fakeDocument.hidden = false;
  fakeDocument.activeElement = null;
  fakeDocument.listeners = {};
  reducedMotion = false;
  vi.stubGlobal('document', fakeDocument);
  vi.stubGlobal('window', {
    setTimeout: (f: () => void, ms: number) => setTimeout(f, ms),
    clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
    matchMedia: (query: string) => ({ matches: reducedMotion && query.includes('reduce') }),
  });
  vi.stubGlobal('history', { state: null, replaceState: vi.fn() });
  vi.stubGlobal('getComputedStyle', () => ({ animationDuration: '1s' }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Eight steps, as on /model/ (Start, five box steps, Result, then the compare step). */
const STEPS = Array.from({ length: 8 }, (_, i) => ({ id: `s${i}`, title: `T${i}`, bar: `B${i}`, ask: `A${i}` }));

/** Three steps, ids a, b, c. */
const STEPS3 = ['a', 'b', 'c'].map((id) => ({ id, title: `T${id}`, bar: `B${id}`, ask: `A${id}` }));

interface Built {
  root: FakeEl;
  panels: FakeEl[];
  back: FakeEl;
  next: FakeEl;
  wizard: Wizard;
  /** The step bar's box; the shell puts a list of one button per step in it. */
  bar: FakeEl;
  /** The live region that reads "Step N of M: title". */
  where: FakeEl;
}

/** The step bar's buttons, in step order. */
const barButtons = (b: Built): FakeEl[] => (b.bar.children[0]?.children ?? []).map((li) => li.children[0]!);

/**
 * An eight-step wizard in the fake DOM (or one panel per step of `extra.steps`), mounted by the real shell.
 * The first `formHolds` panels sit in a form inside the stage.
 */
function mount(extra: Partial<WizardOptions> = {}, formHolds = 0, beforeInit?: (root: FakeEl) => void): Built {
  const root = new FakeEl('div', { 'data-wizard': '' });
  const stage = new FakeEl('div', { 'data-wizard-stage': '' });
  const panels = (extra.steps ?? STEPS).map(() => {
    const panel = new FakeEl('section', { 'data-wizard-panel': '' });
    panel.append(new FakeEl('h2'));
    return panel;
  });
  if (formHolds > 0) {
    const form = new FakeEl('form');
    form.append(...panels.slice(0, formHolds));
    stage.append(form, ...panels.slice(formHolds));
  } else {
    stage.append(...panels);
  }
  const back = new FakeEl('button', { 'data-wizard-back': '' });
  const next = new FakeEl('button', { 'data-wizard-next': '' });
  const where = new FakeEl('p', { 'data-wizard-where': '' });
  root.append(new FakeEl('nav', { 'data-wizard-bar': '' }), stage, back, where, next);
  beforeInit?.(root);
  const wizard = initWizard(root as unknown as HTMLElement, { steps: STEPS, required: {}, isBlank: () => false, ...extra });
  return { root, panels, back, next, wizard, bar: root.children[0]!, where };
}

/** The steps whose panel is on screen. */
const onScreen = (b: Built) => b.panels.flatMap((p, i) => (p.classList.contains('on') ? [i] : []));

/** Let every slide run to its end. */
const settle = () => vi.advanceTimersByTime(5000);

describe('the wizard shell', () => {
  it('moves exactly one step on a double click of Next', () => {
    const b = mount();
    b.next.click();
    vi.advanceTimersByTime(120);
    b.next.click();
    settle();
    expect(b.wizard.current()).toBe(1);
    expect(onScreen(b)).toEqual([1]);
  });

  it('lands on the step the bar shows when Back is clicked during a forward slide', () => {
    const b = mount();
    b.wizard.go(2);
    settle();
    b.next.click(); // sliding from step 3 to step 4; the bar already shows step 4
    b.back.click();
    settle();
    expect(b.wizard.current()).toBe(3);
    expect(onScreen(b)).toEqual([3]);
  });

  it('ends the first slide when Back is clicked during it, though the slide started on step 1', () => {
    const b = mount();
    b.next.click(); // sliding from step 1 to step 2
    expect(b.back.disabled).toBe(false);
    b.back.click();
    expect(b.wizard.current()).toBe(1);
    expect(onScreen(b)).toEqual([1]);
    settle();
    expect(b.wizard.current()).toBe(1);
  });

  it('lands on the step the bar shows when Next is clicked during a back slide', () => {
    const b = mount();
    b.wizard.go(3);
    settle();
    b.back.click(); // sliding from step 4 to step 3
    b.next.click();
    settle();
    expect(b.wizard.current()).toBe(2);
    expect(onScreen(b)).toEqual([2]);
  });

  it('centres the wizard on screen on a step change (top and bottom edge in view), never at load', () => {
    const b = mount();
    expect(b.root.scrolls).toEqual([]);
    b.next.click();
    expect(b.root.scrolls).toEqual([{ block: 'start', behavior: 'smooth' }]);
    settle();
    reducedMotion = true;
    b.next.click();
    settle();
    reducedMotion = false;
    fakeDocument.hidden = true;
    b.back.click();
    expect(b.root.scrolls.slice(1)).toEqual([
      { block: 'start', behavior: 'auto' },
      { block: 'start', behavior: 'auto' },
    ]);
  });

  it('dispatches wizard:step on the root after onStep, with the new index and step id', () => {
    const log: string[] = [];
    const b = mount({ steps: STEPS3, onStep: (i) => log.push(`onStep ${i}`) });
    b.root.addEventListener(WIZARD_STEP_EVENT, ((e: { detail: WizardStepDetail }) => {
      log.push(`event ${e.detail.index} ${e.detail.id}`);
    }) as never);
    b.wizard.go(1);
    expect(log).toEqual([]);
    settle();
    expect(log).toEqual(['onStep 1', 'event 1 b']);
  });

  it('does not dispatch wizard:step for the opening step, nor for a go() to the step already shown', () => {
    const events: unknown[] = [];
    // The listener is on the root before initWizard runs, so an event at init would be caught.
    const b = mount({ steps: STEPS3, start: 2 }, 0, (root) => root.addEventListener(WIZARD_STEP_EVENT, ((e: unknown) => events.push(e)) as never));
    settle();
    expect(events).toEqual([]);
    b.wizard.go(2);
    settle();
    expect(events).toEqual([]);
    expect(b.wizard.current()).toBe(2);
  });

  it('dispatches wizard:step with the target index and id on a backward move too', () => {
    const seen: string[] = [];
    const b = mount({ steps: STEPS3 }, 0, (root) =>
      root.addEventListener(WIZARD_STEP_EVENT, ((e: { detail: WizardStepDetail }) => {
        seen.push(`${e.detail.index} ${e.detail.id}`);
      }) as never),
    );
    b.wizard.go(2);
    settle();
    b.wizard.go(0);
    settle();
    expect(seen).toEqual(['2 c', '0 a']);
  });

  it('opens at a later step in place: no slide, no scroll, no focus move, no hash write', () => {
    const b = mount({ start: 7 });
    expect(b.wizard.current()).toBe(7);
    expect(onScreen(b)).toEqual([7]);
    expect(b.panels.map((p) => p.inert)).toEqual([true, true, true, true, true, true, true, false]);
    for (const p of b.panels) expect(p.classList.contains('wizard-in-fwd')).toBe(false);
    expect(b.root.scrolls).toEqual([]);
    expect(fakeDocument.activeElement).toBeNull();
    expect(history.replaceState).not.toHaveBeenCalled();
    settle();
    expect(b.root.scrolls).toEqual([]);
  });

  it('counts every step up to the opening step as visited, so the bar can go back to each', () => {
    const b = mount({ start: 3 });
    const buttons = barButtons(b);
    expect(buttons.map((x) => x.dataset.state)).toEqual(['visited', 'visited', 'visited', 'current', 'ahead', 'ahead', 'ahead', 'ahead']);
    expect(b.back.disabled).toBe(false);
    buttons[1]!.click();
    settle();
    expect(b.wizard.current()).toBe(1);
    // A step change after load scrolls as usual.
    expect(b.root.scrolls).toHaveLength(1);
  });

  it('opens at the first step when the opening step is out of range', () => {
    expect(mount({ start: 8 }).wizard.current()).toBe(0);
    expect(mount({ start: -1 }).wizard.current()).toBe(0);
    expect(mount({ start: 1.5 }).wizard.current()).toBe(0);
  });

  // On /model/ the form holds the first six panels; the Result panel and then the compare step's panel sit after it.
  it('finds the panels a form inside the stage holds, and the panels after it, in step order', () => {
    const b = mount({}, 6);
    b.wizard.go(7);
    settle();
    expect(b.wizard.current()).toBe(7);
    expect(onScreen(b)).toEqual([7]);
    b.back.click();
    settle();
    expect(onScreen(b)).toEqual([6]);
    b.back.click();
    settle();
    expect(onScreen(b)).toEqual([5]);
  });

  // The real /model/ steps: Result is no longer the end, so Next goes on from it to the look-ahead step, where it stops.
  it('on the /model/ steps, goes Next from Result to the compare step, stops there, and goes Back to Result', () => {
    const b = mount({ steps: WIZARD_STEPS, start: WIZARD_STEPS.findIndex((s) => s.id === 'result') }, 6);
    expect(b.where.textContent).toBe('Step 7 of 8: Result');
    expect(b.next.disabled).toBe(false);
    b.next.click();
    settle();
    expect(b.wizard.current()).toBe(7);
    expect(onScreen(b)).toEqual([7]);
    expect(b.where.textContent).toBe('Step 8 of 8: How the foundation formula would work');
    expect(history.replaceState).toHaveBeenLastCalledWith(null, '', '#step-8');
    expect(b.next.disabled).toBe(true);
    expect(b.back.disabled).toBe(false);
    expect(barButtons(b).map((x) => x.getAttribute('aria-label'))[7]).toBe('8 New formula, step 8 of 8');
    b.next.click();
    settle();
    expect(b.wizard.current()).toBe(7);
    b.back.click();
    settle();
    expect(b.wizard.current()).toBe(6);
    expect(onScreen(b)).toEqual([6]);
    expect(b.where.textContent).toBe('Step 7 of 8: Result');
    expect(history.replaceState).toHaveBeenLastCalledWith(null, '', '#step-7');
    expect(b.next.disabled).toBe(false);
  });
});

describe('the wizard shell: canLeave', () => {
  it('stays on the step when Next is clicked and canLeave says no', () => {
    const canLeave = vi.fn(() => false);
    const b = mount({ canLeave });
    b.next.click();
    settle();
    expect(canLeave).toHaveBeenCalledWith(0);
    expect(b.wizard.current()).toBe(0);
    expect(onScreen(b)).toEqual([0]);
    expect(barButtons(b).map((x) => x.dataset.state)).toEqual(['current', ...Array(7).fill('ahead')]);
    expect(b.panels.map((p) => p.inert)).toEqual([false, ...Array(7).fill(true)]);
    expect(b.where.textContent).toBe('Step 1 of 8: T0');
    expect(b.root.scrolls).toEqual([]);
    expect(history.replaceState).not.toHaveBeenCalled();
  });

  it('does not count the blocked step as visited, so the bar cannot reach it', () => {
    let open = false;
    const b = mount({ canLeave: () => open });
    b.next.click();
    settle();
    expect(barButtons(b)[1]!.disabled).toBe(true);
    open = true;
    b.next.click();
    settle();
    expect(b.wizard.current()).toBe(1);
  });

  it('blocks a go() jump forward too, and a later try works once canLeave says yes', () => {
    let open = false;
    const b = mount({ canLeave: () => open });
    b.wizard.go(5);
    settle();
    expect(b.wizard.current()).toBe(0);
    open = true;
    b.wizard.go(5);
    settle();
    expect(b.wizard.current()).toBe(5);
  });

  it('blocks a click on a later visited step, and never blocks a click on an earlier one', () => {
    const b = mount({ start: 4, canLeave: (from) => from !== 1 });
    const buttons = barButtons(b);
    buttons[1]!.click(); // back to step 2: allowed
    settle();
    expect(b.wizard.current()).toBe(1);
    buttons[3]!.click(); // forward to visited step 4: canLeave(1) is false
    settle();
    expect(b.wizard.current()).toBe(1);
    expect(onScreen(b)).toEqual([1]);
    buttons[0]!.click(); // earlier: allowed
    settle();
    expect(b.wizard.current()).toBe(0);
  });

  it('never blocks Back, even when canLeave says no everywhere', () => {
    const b = mount({ start: 3, canLeave: () => false });
    b.back.click();
    settle();
    expect(b.wizard.current()).toBe(2);
    b.back.click();
    settle();
    expect(b.wizard.current()).toBe(1);
    expect(history.replaceState).toHaveBeenLastCalledWith(null, '', '#step-2');
    b.next.click();
    settle();
    expect(b.wizard.current()).toBe(1);
  });

  it('asks canLeave about the step being left, one step at a time', () => {
    const asked: number[] = [];
    const b = mount({
      canLeave: (from) => {
        asked.push(from);
        return from !== 2;
      },
    });
    b.next.click();
    settle();
    b.next.click();
    settle();
    b.next.click(); // step 3 is the one that says no
    settle();
    expect(b.wizard.current()).toBe(2);
    expect(asked).toEqual([0, 1, 2]);
    b.back.click();
    settle();
    expect(b.wizard.current()).toBe(1);
    expect(asked).toEqual([0, 1, 2]); // Back never asks
  });

  it('is not asked when the move goes nowhere (the same step, or out of range)', () => {
    const canLeave = vi.fn(() => true);
    const b = mount({ canLeave });
    b.wizard.go(0);
    b.wizard.go(8);
    b.wizard.go(-1);
    expect(canLeave).not.toHaveBeenCalled();
  });

  it('finishes a slide in progress before asking, so it asks about the step it landed on', () => {
    const asked: number[] = [];
    const b = mount({ canLeave: (from) => (asked.push(from), true) });
    b.next.click(); // sliding 0 -> 1
    b.wizard.go(2); // finishes that slide, then asks about step 1
    settle();
    expect(asked).toEqual([0, 1]);
    expect(b.wizard.current()).toBe(2);
  });

  it('keeps a slide in progress when a forward go() during it is blocked', () => {
    const b = mount({ canLeave: (from) => from === 0 });
    b.next.click(); // sliding 0 -> 1, allowed
    b.wizard.go(2); // slide finishes at step 1; canLeave(1) is false
    settle();
    expect(b.wizard.current()).toBe(1);
    expect(onScreen(b)).toEqual([1]);
  });

  it('with a canLeave that always says yes, moves as it does without one', () => {
    const b = mount({ canLeave: () => true });
    b.next.click();
    settle();
    b.next.click();
    settle();
    expect(b.wizard.current()).toBe(2);
    b.back.click();
    settle();
    expect(b.wizard.current()).toBe(1);
  });
});

describe('the wizard shell: canLeave on a jump over several steps', () => {
  it('refuses a jump from step 1 to a later visited step when the gate at step 2 is closed, and stops asking there', () => {
    const asked: number[] = [];
    const b = mount({
      start: 5,
      canLeave: (k) => (asked.push(k), k !== 1),
    });
    barButtons(b)[0]!.click(); // back to step 1: never asked
    settle();
    expect(b.wizard.current()).toBe(0);
    expect(asked).toEqual([]);
    barButtons(b)[3]!.click(); // visited, but step 2's gate is closed
    settle();
    expect(b.wizard.current()).toBe(0);
    expect(onScreen(b)).toEqual([0]);
    expect(asked).toEqual([0, 1]); // stopped at the first false: steps 3 and on were not asked
    b.wizard.go(5);
    settle();
    expect(b.wizard.current()).toBe(0);
  });

  it('allows that jump when every gate in the range is open, asking each step it passes', () => {
    const asked: number[] = [];
    const b = mount({ start: 5, canLeave: (k) => (asked.push(k), k < 3) });
    barButtons(b)[0]!.click();
    settle();
    barButtons(b)[3]!.click(); // steps 1, 2 and 3 must say yes; the gate at step 4 is not asked
    settle();
    expect(asked).toEqual([0, 1, 2]);
    expect(b.wizard.current()).toBe(3);
    expect(onScreen(b)).toEqual([3]);
    b.wizard.go(5); // step 4's gate is closed
    settle();
    expect(b.wizard.current()).toBe(3);
  });

  it('allows one Next from step 1 when canLeave(0) is true, even if canLeave(1) is false', () => {
    const b = mount({ canLeave: (k) => k === 0 });
    b.next.click();
    settle();
    expect(b.wizard.current()).toBe(1);
    b.next.click();
    settle();
    expect(b.wizard.current()).toBe(1);
  });
});
