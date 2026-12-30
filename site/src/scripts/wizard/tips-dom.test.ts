import { describe, expect, it } from 'vitest';

import { WIZARD_STEP_EVENT } from './shell.ts';
import { safeStore } from './tips.ts';
import { mountTips, resolveTips, type DriverFactory } from './tips-dom.ts';

// Node only, no jsdom: a tiny fake element. A selector finds whatever the test registered under that exact string.
class N {
  children: N[] = [];
  parent: N | null = null;
  hidden = false;
  className = '';
  textContent = 'text';
  offsetParent: object | null = {};
  display = 'block';
  focus: () => void = () => {};
  get parentNode(): N | null {
    return this.parent;
  }
  get isConnected(): boolean {
    return this.parent !== null;
  }
  dataset: Record<string, string> = {};
  readonly attrs = new Map<string, string>();
  readonly found = new Map<string, N>();
  private readonly listeners = new Map<string, Array<(ev: unknown) => void>>();
  constructor(readonly tagName: string) {}
  setAttribute(k: string, v: string): void {
    this.attrs.set(k, v);
  }
  hasAttribute(k: string): boolean {
    return this.attrs.has(k);
  }
  appendChild(n: N): void {
    n.parent = this;
    this.children.push(n);
  }
  querySelector(sel: string): N | null {
    return this.found.get(sel) ?? null;
  }
  insertBefore(n: N, ref: N | null): void {
    n.parent = this;
    const at = ref ? this.children.indexOf(ref) : this.children.length;
    this.children.splice(at, 0, n);
  }
  get firstChild(): N | null {
    return this.children[0] ?? null;
  }
  remove(): void {
    this.parent?.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }
  addEventListener(type: string, fn: (ev: unknown) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  removeEventListener(type: string, fn: (ev: unknown) => void): void {
    this.listeners.set(type, (this.listeners.get(type) ?? []).filter((f) => f !== fn));
  }
  fire(type: string, ev: unknown = {}): void {
    for (const fn of this.listeners.get(type) ?? []) fn(ev);
  }
}

interface Run {
  config: Record<string, unknown>;
  destroyed: number;
  highlighted: unknown[];
  drove: boolean;
  /** Pretend the visitor reached tip `i`. */
  reach(i: number): void;
}

const SALT = ['.wizard-ask', '.wizard-boxes', '.wizard-math', '.wizard-math .wizard-legend', '.wizard-boxes legend', '.wizard-math-title'];

function setup(opts: { broken?: boolean; seed?: Record<string, string>; hide?: string[]; reduce?: boolean; gate?: Promise<void> } = {}) {
  const data: Record<string, string> = { ...opts.seed };
  const storage = {
    getItem: (k: string) => {
      if (opts.broken) throw new Error('denied');
      return data[k] ?? null;
    },
    setItem: (k: string, v: string) => {
      if (opts.broken) throw new Error('denied');
      data[k] = v;
    },
  } as unknown as Storage;
  const store = safeStore(() => storage);

  const root = new N('div');
  const row = new N('div');
  row.hidden = true;
  const tourBtn = new N('button');
  const switchBtn = new N('button');
  switchBtn.textContent = 'Tips: off';
  const offer = new N('p');
  offer.hidden = true;
  const yes = new N('button');
  const no = new N('button');
  root.found.set('[data-wizard-tips]', row);
  root.found.set('[data-tips-tour]', tourBtn);
  root.found.set('[data-tips-switch]', switchBtn);
  root.found.set('[data-tips-offer]', offer);
  root.found.set('[data-tips-offer-yes]', yes);
  root.found.set('[data-tips-offer-no]', no);

  const doc = new N('doc');
  const panels = new Map<string, N>();
  const addPanel = (step: string) => {
    const p = new N('section');
    p.dataset.step = step;
    for (const sel of SALT) {
      const el = new N('div');
      if (opts.hide?.includes(sel)) el.offsetParent = null;
      if (sel === '.wizard-math') el.setAttribute('data-math', step);
      p.found.set(sel, el);
    }
    root.found.set(`.wizard-panel[data-step="${step}"]`, p);
    panels.set(step, p);
    return p;
  };
  const foot = new N('div');
  doc.found.set('.wizard-foot', foot);
  const students = addPanel('students');
  addPanel('extra_weight');
  let on = 'students';
  const setCurrent = (step: string) => {
    on = step;
    root.found.set('.wizard-panel.on', panels.get(step)!);
  };
  setCurrent(on);

  const view = {
    getComputedStyle: (el: N) => ({ position: 'static', display: el.display }),
    matchMedia: () => ({ matches: opts.reduce === true }),
  };
  const fake = Object.assign(doc, {
    activeElement: null as N | null,
    defaultView: view,
    createElement: (tag: string) => new N(tag),
  });
  tourBtn.focus = () => {
    fake.activeElement = tourBtn;
  };
  // The Start step: its cards are a grid the page lays out.
  const start = addPanel('start');
  const cards = new N('div');
  cards.display = 'grid';
  cards.parent = start;
  start.children = [cards];
  start.found.set('.wizard-cards', cards);

  const runs: Run[] = [];
  const loadDriver = async (): Promise<DriverFactory> => {
    if (opts.gate) await opts.gate;
    return ((config: Record<string, unknown>) => {
      const run: Run = { config, destroyed: 0, highlighted: [], drove: false, reach: () => {} };
      let active = 0;
      const d = {
        getActiveIndex: () => active,
        drive: () => {
          run.drove = true;
        },
        highlight: (s: unknown) => run.highlighted.push(s),
        destroy: () => {
          run.destroyed++;
          (config.onDestroyed as () => void)();
        },
      };
      run.reach = (i) => {
        active = i;
        (config.onHighlighted as (a: unknown, b: unknown, c: unknown) => void)(null, null, { driver: d });
      };
      runs.push(run);
      return d;
    }) as unknown as DriverFactory;
  };

  const sent: Array<{ name: string; props: Record<string, unknown>; page: string | undefined }> = [];
  const send = ((name: string, props: Record<string, unknown>, o?: { page?: string }) => {
    sent.push({ name, props, page: o?.page });
  }) as never;

  const watchers: Array<{ target: unknown; cb: () => void; disconnected: boolean }> = [];
  const observe = (target: unknown, cb: () => void) => {
    const w = { target, cb, disconnected: false };
    watchers.push(w);
    return {
      disconnect: () => {
        w.disconnected = true;
      },
    };
  };
  /** The page rewrote the children of `target` (innerHTML): the children go, then the live observers run. */
  const rewrite = (target: N) => {
    for (const c of target.children) c.parent = null;
    target.children = [];
    for (const w of watchers) if (w.target === target && !w.disconnected) w.cb();
  };
  switchBtn.focus = () => {
    fake.activeElement = switchBtn;
  };
  const mount = () => mountTips(root as never, 'funding_taxes', { store, loadDriver, send, doc: fake as never, observe: observe as never });
  const step = (id: string) => {
    setCurrent(id);
    root.fire(WIZARD_STEP_EVENT, { detail: { index: 1, id } });
  };
  const flush = () => new Promise<void>((r) => setTimeout(r, 0));
  return { data, root, row, tourBtn, switchBtn, offer, yes, no, students, start, cards, foot, fake, runs, sent, mount, step, flush, panels, watchers, rewrite };
}

describe('mountTips', () => {
  it('shows the row, sets the switch off and shows the offer on a fresh store', () => {
    const s = setup();
    s.mount();
    expect(s.row.hidden).toBe(false);
    expect(s.switchBtn.textContent).toBe('Tips: off');
    expect(s.switchBtn.attrs.get('aria-pressed')).toBe('false');
    expect(s.offer.hidden).toBe(false);
    expect(s.students.found.get('.wizard-boxes')!.children).toHaveLength(0);
  });

  it('Take a short tour: stores on, hides the offer, tours the current step with overlayOpacity 0.15', async () => {
    const s = setup();
    s.mount();
    s.yes.fire('click');
    await s.flush();
    expect(s.data['vtsb-tips']).toBe('on');
    expect(s.data['vtsb-tips-offered']).toBe('1');
    expect(s.offer.hidden).toBe(true);
    expect(s.switchBtn.textContent).toBe('Tips: on');
    expect(s.runs).toHaveLength(1);
    expect(s.runs[0]!.config).toMatchObject({
      overlayOpacity: 0.15,
      showProgress: true,
      allowClose: true,
      popoverClass: 'vtsb-tip',
      animate: true,
      nextBtnText: 'Next',
      prevBtnText: 'Back',
      doneBtnText: 'Done',
    });
    expect(s.runs[0]!.drove).toBe(true);
    expect((s.runs[0]!.config.steps as unknown[]).length).toBeGreaterThan(1);
    expect(s.sent.find((e) => e.name === 'tips_offer_answered')).toEqual({
      name: 'tips_offer_answered',
      props: { answer: 'yes' },
      page: 'funding_taxes',
    });
    expect(s.sent.find((e) => e.name === 'tips_tour_started')?.props).toEqual({ step: 'students', source: 'offer' });
    // markers appear once tips are on
    expect(s.students.found.get('.wizard-boxes')!.children).toHaveLength(1);
  });

  it('No thanks: stores off and hides the offer; no tour', async () => {
    const s = setup();
    s.mount();
    s.no.fire('click');
    await s.flush();
    expect(s.data['vtsb-tips']).toBe('off');
    expect(s.data['vtsb-tips-offered']).toBe('1');
    expect(s.offer.hidden).toBe(true);
    expect(s.runs).toHaveLength(0);
    expect(s.sent).toEqual([{ name: 'tips_offer_answered', props: { answer: 'no' }, page: 'funding_taxes' }]);
  });

  it('auto-plays a step once per load, not while a box has focus, and not when off', async () => {
    const off = setup({ seed: { 'vtsb-tips': 'off', 'vtsb-tips-offered': '1' } });
    off.mount();
    off.step('extra_weight');
    await off.flush();
    expect(off.runs).toHaveLength(0);

    const s = setup({ seed: { 'vtsb-tips': 'on', 'vtsb-tips-offered': '1' } });
    s.mount();
    s.fake.activeElement = new N('INPUT');
    s.step('students');
    await s.flush();
    expect(s.runs).toHaveLength(0);
    s.fake.activeElement = new N('H2');
    s.step('students');
    await s.flush();
    expect(s.runs).toHaveLength(1);
    expect(s.sent.at(-1)?.props).toEqual({ step: 'students', source: 'auto' });
    s.step('students');
    await s.flush();
    expect(s.runs).toHaveLength(1);
  });

  it('destroys an open tour on wizard:step', async () => {
    const s = setup({ seed: { 'vtsb-tips': 'on', 'vtsb-tips-offered': '1' } });
    s.mount();
    s.tourBtn.fire('click');
    await s.flush();
    expect(s.runs).toHaveLength(1);
    expect(s.runs[0]!.destroyed).toBe(0);
    s.step('extra_weight');
    expect(s.runs[0]!.destroyed).toBe(1);
    await s.flush();
    // the next step's tour plays once
    expect(s.runs).toHaveLength(2);
    expect(s.runs[1]!.destroyed).toBe(0);
  });

  it('drops tips whose element is hidden or missing, and opens nothing when none are left', async () => {
    const some = setup({ hide: ['.wizard-boxes legend'] });
    some.mount();
    some.tourBtn.fire('click');
    await some.flush();
    const titles = (some.runs[0]!.config.steps as Array<{ popover: { title: string } }>).map((x) => x.popover.title);
    expect(titles).not.toContain('The boxes');
    expect(titles).toContain('This step');
    // `.wizard-foot` is found on the document, so it joins; the legend and help tips use registered elements

    const none = setup({ hide: SALT });
    none.foot.offsetParent = null;
    none.mount();
    none.tourBtn.fire('click');
    await none.flush();
    expect(none.runs).toHaveLength(0);
    expect(none.sent.filter((e) => e.name === 'tips_tour_started')).toHaveLength(0);

    const missing = setup();
    missing.panels.get('students')!.found.clear();
    missing.foot.textContent = '  ';
    missing.mount();
    missing.tourBtn.fire('click');
    await missing.flush();
    expect(missing.runs).toHaveLength(0);
  });

  it('a marker opens one tip with overlayOpacity 0 and a named button', async () => {
    const s = setup({ seed: { 'vtsb-tips': 'on', 'vtsb-tips-offered': '1' } });
    s.mount();
    const boxes = s.students.found.get('.wizard-boxes')!;
    const marker = boxes.children[0]!;
    expect(marker.tagName).toBe('button');
    expect(marker.className).toBe('wizard-tip-marker');
    expect(marker.attrs.get('type')).toBe('button');
    expect(marker.attrs.get('aria-label')).toMatch(/^Tip: .+/);
    expect(marker.textContent).toBe('?');
    marker.fire('click', { stopPropagation: () => {} });
    await s.flush();
    expect(s.runs).toHaveLength(1);
    expect(s.runs[0]!.config).toMatchObject({ overlayOpacity: 0, showProgress: false, popoverClass: 'vtsb-tip' });
    expect(s.runs[0]!.highlighted).toHaveLength(1);
    expect(s.runs[0]!.drove).toBe(false);
    expect(s.sent.find((e) => e.name === 'tips_tour_started')?.props).toEqual({ step: 'students', source: 'marker' });
    // one marker per element, and markers leave with the step
    s.step('extra_weight');
    expect(boxes.children).toHaveLength(0);
  });

  it('a broken store never shows the offer, and the tour button still tours', async () => {
    const s = setup({ broken: true });
    const m = s.mount();
    expect(s.offer.hidden).toBe(true);
    s.tourBtn.fire('click');
    await s.flush();
    expect(s.runs).toHaveLength(1);
    // the switch works for this page: markers on, then a later step auto-plays
    s.switchBtn.fire('click');
    expect(s.switchBtn.textContent).toBe('Tips: on');
    expect(s.students.found.get('.wizard-boxes')!.children).toHaveLength(1);
    s.step('extra_weight');
    await s.flush();
    expect(s.runs).toHaveLength(2);
    expect(s.sent.at(-1)?.props).toEqual({ step: 'extra_weight', source: 'auto' });
    // and off again removes the markers
    s.switchBtn.fire('click');
    expect(s.switchBtn.attrs.get('aria-pressed')).toBe('false');
    expect(s.panels.get('extra_weight')!.found.get('.wizard-boxes')!.children).toHaveLength(0);
    m.destroy();
  });

  it('sends tips_* events with page and no typed values', async () => {
    const s = setup({ seed: { 'vtsb-tips': 'on', 'vtsb-tips-offered': '1' } });
    s.mount();
    s.tourBtn.fire('click');
    await s.flush();
    const total = (s.runs[0]!.config.steps as unknown[]).length;
    s.runs[0]!.reach(total - 1);
    s.step('extra_weight');
    await s.flush();
    s.runs[1]!.reach(0);
    s.step('students');
    const names = s.sent.map((e) => e.name);
    expect(names.every((n) => n.startsWith('tips_'))).toBe(true);
    expect(s.sent.every((e) => e.page === 'funding_taxes')).toBe(true);
    const finished = s.sent.filter((e) => e.name === 'tips_tour_finished');
    expect(finished[0]!.props).toEqual({ step: 'students', reached_end: true });
    expect(finished[1]!.props).toEqual({ step: 'extra_weight', reached_end: false });
    for (const e of s.sent) {
      for (const v of Object.values(e.props)) expect(['string', 'boolean']).toContain(typeof v);
    }
  });

  it('does not draw markers on a step while tips are off', () => {
    const s = setup({ seed: { 'vtsb-tips': 'off', 'vtsb-tips-offered': '1' } });
    s.mount();
    s.step('extra_weight');
    const p = s.panels.get('extra_weight')!;
    expect(p.found.get('.wizard-boxes')!.children).toHaveLength(0);
    expect(p.found.get('.wizard-math')!.children).toHaveLength(0);
  });

  it('passes each tip’s side on to the driver step’s popover', async () => {
    const s = setup();
    s.mount();
    s.tourBtn.fire('click');
    await s.flush();
    const steps = s.runs[0]!.config.steps as Array<{ popover: { title: string; side?: string }; scrollIntoView?: boolean }>;
    expect(steps.find((x) => x.popover.title === 'This step')!.popover.side).toBe('bottom');
    expect(steps.find((x) => x.popover.title === 'This step')!.scrollIntoView).toBeUndefined();
    expect(steps.find((x) => x.popover.title === 'Ready?')!.popover.side).toBe('top');
    expect(steps.find((x) => x.popover.title === 'Ready?')!.scrollIntoView).toBe(false);
    expect(steps.find((x) => x.popover.title === 'The boxes')!.popover.side).toBe('top');
    expect(steps.find((x) => x.popover.title === 'The boxes')!.scrollIntoView).toBe(false);
  });

  it('drops a tour whose driver finished loading after the step changed', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const s = setup({ gate });
    s.mount();
    s.tourBtn.fire('click');
    s.step('extra_weight');
    release();
    await s.flush();
    expect(s.runs).toHaveLength(0);
    expect(s.sent.filter((e) => e.name === 'tips_tour_started')).toHaveLength(0);
  });

  it('puts the marker for a grid of cards just before it, not inside it; column markers stay first children', () => {
    const s = setup({ seed: { 'vtsb-tips': 'on', 'vtsb-tips-offered': '1' } });
    s.root.found.set('.wizard-panel.on', s.start);
    s.mount();
    expect(s.cards.children).toHaveLength(0);
    expect(s.start.children).toHaveLength(2);
    expect(s.start.children[0]!.className).toBe('wizard-tip-marker');
    expect(s.start.children[1]).toBe(s.cards);
    s.step('students');
    expect(s.start.children).toEqual([s.cards]);
    expect(s.students.found.get('.wizard-boxes')!.children[0]!.className).toBe('wizard-tip-marker');
  });

  it('after the offer’s tour ends with the offer button hidden, focus goes to Show me around', async () => {
    const s = setup();
    s.mount();
    s.fake.activeElement = s.yes;
    s.yes.fire('click');
    s.yes.offsetParent = null; // the offer is now hidden
    await s.flush();
    (s.runs[0]!.config.onDestroyed as () => void)();
    await s.flush();
    expect(s.fake.activeElement).toBe(s.tourBtn);
  });

  it('leaves focus alone after a tour when it sits on a shown element', async () => {
    const s = setup({ seed: { 'vtsb-tips': 'on', 'vtsb-tips-offered': '1' } });
    s.mount();
    s.tourBtn.fire('click');
    await s.flush();
    const h2 = new N('H2');
    s.fake.activeElement = h2;
    (s.runs[0]!.config.onDestroyed as () => void)();
    await s.flush();
    expect(s.fake.activeElement).toBe(h2);
  });

  it('a marker’s tip points at the short anchor, while the marker sits in the column', async () => {
    const s = setup({ seed: { 'vtsb-tips': 'on', 'vtsb-tips-offered': '1' } });
    s.mount();
    const column = s.students.found.get('.wizard-boxes')!;
    const anchor = s.students.found.get('.wizard-boxes legend')!;
    expect(column.children[0]!.className).toBe('wizard-tip-marker');
    expect(anchor.children).toHaveLength(0);
    column.children[0]!.fire('click', { stopPropagation: () => {} });
    await s.flush();
    expect((s.runs[0]!.highlighted[0] as { element: unknown }).element).toBe(anchor);
  });

  it('after a marker’s tip closes, focus goes back to that marker (not to Show me around)', async () => {
    const s = setup({ seed: { 'vtsb-tips': 'on', 'vtsb-tips-offered': '1' } });
    s.mount();
    const marker = s.students.found.get('.wizard-boxes')!.children[0]!;
    marker.focus = () => {
      s.fake.activeElement = marker;
    };
    marker.fire('click', { stopPropagation: () => {} });
    await s.flush();
    s.fake.activeElement = null; // driver.js leaves focus on the page
    (s.runs[0]!.config.onDestroyed as () => void)();
    await s.flush();
    expect(s.fake.activeElement).toBe(marker);
  });

  it('brings a top tip’s anchor to the middle when it sits near the top of the screen', async () => {
    const s = setup();
    s.mount();
    s.tourBtn.fire('click');
    await s.flush();
    const started = s.runs[0]!.config.onHighlightStarted as (a: unknown, b: unknown) => void;
    const el = (top: number) => {
      const calls: unknown[] = [];
      return { calls, getBoundingClientRect: () => ({ top }), scrollIntoView: (o: unknown) => calls.push(o) };
    };
    const high = el(75);
    const low = el(500);
    const bottomTip = el(75);
    started(high, { popover: { side: 'top' } });
    started(low, { popover: { side: 'top' } });
    started(bottomTip, { popover: { side: 'bottom' } });
    expect(high.calls).toEqual([{ block: 'center', behavior: 'instant' }]);
    expect(low.calls).toEqual([]);
    expect(bottomTip.calls).toEqual([]);
  });

  it('turns animation off when the visitor prefers reduced motion', async () => {
    const s = setup({ reduce: true });
    s.mount();
    s.tourBtn.fire('click');
    await s.flush();
    expect(s.runs[0]!.config.animate).toBe(false);
  });

  it('strips the popup attributes driver.js puts on a lit paragraph, but not on a button', async () => {
    const s = setup();
    s.mount();
    s.tourBtn.fire('click');
    await s.flush();
    const lit = (tagName: string) => {
      const removed: string[] = [];
      return { tagName, removed, removeAttribute: (a: string) => removed.push(a) };
    };
    const p = lit('P');
    const b = lit('BUTTON');
    const sm = lit('SUMMARY');
    const onHighlighted = s.runs[0]!.config.onHighlighted as (a: unknown, b: unknown, c: unknown) => void;
    const opts = { driver: { getActiveIndex: () => 0 } };
    onHighlighted(p, null, opts);
    onHighlighted(b, null, opts);
    onHighlighted(sm, null, opts);
    expect(p.removed).toEqual(['aria-haspopup', 'aria-expanded', 'aria-controls']);
    expect(sm.removed).toEqual(['aria-haspopup', 'aria-expanded', 'aria-controls']);
    expect(b.removed).toEqual([]);
  });

  it('keeps the math marker alive when the math box is rewritten, and stops watching after a step change', async () => {
    const s = setup({ seed: { 'vtsb-tips': 'on', 'vtsb-tips-offered': '1' } });
    s.mount();
    const math = s.students.found.get('.wizard-math')!;
    const marker = math.children[0]!;
    expect(marker.className).toBe('wizard-tip-marker');
    s.rewrite(math);
    expect(math.children[0]).toBe(marker);
    expect(math.children).toHaveLength(1);
    s.rewrite(math); // a second redraw
    expect(math.children).toEqual([marker]);
    s.step('extra_weight');
    expect(s.watchers.filter((w) => w.target === math).every((w) => w.disconnected)).toBe(true);
    s.rewrite(math);
    expect(math.children).toEqual([]);
  });

  it('puts “Turn tips off” in a tour popover’s footer, not in a marker tip', async () => {
    const s = setup({ seed: { 'vtsb-tips': 'on', 'vtsb-tips-offered': '1' } });
    s.mount();
    s.tourBtn.fire('click');
    await s.flush();
    const render = s.runs[0]!.config.onPopoverRender as (p: { footer: N }) => void;
    const footer = new N('div');
    render({ footer });
    expect(footer.children).toHaveLength(1);
    expect(footer.children[0]!.textContent).toBe('Turn tips off');
    expect(footer.children[0]!.attrs.get('type')).toBe('button');
    s.students.found.get('.wizard-boxes')!.children[0]!.fire('click', { stopPropagation: () => {} });
    await s.flush();
    expect(s.runs[1]!.config.onPopoverRender).toBeUndefined();
  });

  it('“Turn tips off” turns tips off, clears the markers, closes the tour and focuses the switch', async () => {
    const s = setup({ seed: { 'vtsb-tips': 'on', 'vtsb-tips-offered': '1' } });
    s.mount();
    s.tourBtn.fire('click');
    await s.flush();
    const footer = new N('div');
    (s.runs[0]!.config.onPopoverRender as (p: { footer: N }) => void)({ footer });
    footer.children[0]!.fire('click');
    expect(s.switchBtn.attrs.get('aria-pressed')).toBe('false');
    expect(s.switchBtn.textContent).toBe('Tips: off');
    expect(s.data['vtsb-tips']).toBe('off');
    expect(s.students.found.get('.wizard-boxes')!.children).toHaveLength(0);
    expect(s.runs[0]!.destroyed).toBe(1);
    s.fake.activeElement = null; // driver.js leaves focus on the page
    await s.flush();
    expect(s.fake.activeElement).toBe(s.switchBtn);
  });

  it('a step toured by hand does not play again by itself', async () => {
    const s = setup({ seed: { 'vtsb-tips': 'on', 'vtsb-tips-offered': '1' } });
    s.mount();
    s.tourBtn.fire('click'); // students, by the button
    await s.flush();
    s.step('extra_weight');
    await s.flush();
    expect(s.runs).toHaveLength(2);
    s.step('students');
    await s.flush();
    expect(s.runs).toHaveLength(2);
  });
});

describe('resolveTips', () => {
  it('resolves an absolute tip from the document and skips a hidden panel tip', () => {
    const s = setup({ hide: ['.wizard-boxes'] });
    const tips = [
      { key: 'boxes', selector: '.wizard-boxes', title: 'B', text: 't' },
      { key: 'ask', selector: '.wizard-ask', title: 'A', text: 't' },
      { key: 'next', selector: '.wizard-foot', title: 'N', text: 't', absolute: true as const },
    ];
    const out = resolveTips(tips, s.students as never, s.fake as never);
    expect(out.map((o) => o.tip.key)).toEqual(['ask', 'next']);
    expect(out[1]!.el).toBe(s.foot);
    expect(out[0]!.el).toBe(s.students.found.get('.wizard-ask'));
  });
});
