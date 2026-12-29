/**
 * Test support for `small-school-rows-dom.ts` (no jsdom in this repo): a fake document just big
 * enough for `mountSchoolRows`, and a tiny HTML reader that builds it from the page's own markup,
 * so tests mount the rows from the real template exactly as the page script does. Shared by
 * `small-school-rows-dom.test.ts` and the wizard tests that check the boxes the script makes
 * (`wizard/steps.test.ts`, `wizard/model-page-source.test.ts`). Test only: no page script imports it.
 */
import { SMALL_SCHOOL_CAP } from '@vt-budget/model';

import { MODEL_SCHOOL_ROWS, mountSchoolRows, type RowsDocument, type SchoolRows, type SchoolRowsOptions } from './small-school-rows-dom.ts';

/** Elements that never have a closing tag. */
const VOID = new Set(['input', 'br', 'img', 'hr', 'meta', 'link']);

/** The one part of an event the page scripts read: where it started. */
export interface FakeEvent {
  readonly type: string;
  readonly target: FakeEl;
}

/** Just enough of an element: attributes, children, text, value, hidden/disabled, clicks and focus. */
export class FakeEl {
  readonly attrs = new Map<string, string>();
  children: FakeEl[] = [];
  parent: FakeEl | null = null;
  value = '';
  hidden = false;
  disabled = false;
  /** A checkbox's tick (district-schools-dom.ts's suggestions). */
  checked = false;
  /** A `<template>`'s content: a fragment outside the document, as in the browser. */
  content: FakeEl | null = null;
  private text = '';
  private readonly listeners = new Map<string, Array<(event: FakeEvent) => void>>();

  constructor(
    readonly tag: string,
    readonly doc: FakeDocument,
  ) {}

  get id(): string {
    return this.attrs.get('id') ?? '';
  }
  set className(value: string) {
    this.attrs.set('class', value);
  }
  get className(): string {
    return this.attrs.get('class') ?? '';
  }
  get textContent(): string {
    return this.text + this.children.map((c) => c.textContent).join('');
  }
  set textContent(value: string) {
    this.text = value;
    for (const child of this.children) child.parent = null;
    this.children = [];
  }
  /** Text the reader found directly inside this element. */
  addText(value: string): void {
    this.text += value;
  }
  get lastElementChild(): FakeEl | null {
    return this.children.at(-1) ?? null;
  }

  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }
  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
  }
  hasAttribute(name: string): boolean {
    return this.attrs.has(name);
  }

  /** Appends elements; a fragment (`#fragment`) gives up its children, as in the browser. */
  append(...nodes: FakeEl[]): void {
    for (const node of nodes) {
      const moved = node.tag === '#fragment' ? [...node.children] : [node];
      if (node.tag === '#fragment') node.children = [];
      for (const el of moved) {
        el.parent?.children.splice(el.parent.children.indexOf(el), 1);
        el.parent = this;
        this.children.push(el);
      }
    }
  }
  remove(): void {
    if (!this.parent) return;
    this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
    if (this.doc.activeElement && this.contains(this.doc.activeElement)) this.doc.activeElement = null;
  }
  contains(el: FakeEl): boolean {
    return el === this || this.children.some((c) => c.contains(el));
  }

  /** Every element below this one, in page order (not inside a template's content). */
  descendants(): FakeEl[] {
    return this.children.flatMap((c) => [c, ...c.descendants()]);
  }
  /** Selectors of the forms `tag`, `[attr]`, `[attr="value"]` and `tag[attr="value"]`. */
  querySelectorAll(selector: string): FakeEl[] {
    const m = /^([a-z]*)(?:\[([\w-]+)(?:="([^"]*)")?\])?$/.exec(selector);
    if (!m) throw new Error(`fake selector not supported: ${selector}`);
    const [, tag, attr, value] = m;
    return this.descendants().filter(
      (el) => (!tag || el.tag === tag) && (!attr || (el.attrs.has(attr) && (value === undefined || el.attrs.get(attr) === value))),
    );
  }
  querySelector(selector: string): FakeEl | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  /** A copy, without listeners (as the browser's cloneNode); `deep` copies children and template content. */
  cloneNode(deep = false): FakeEl {
    const copy = new FakeEl(this.tag, this.doc);
    for (const [k, v] of this.attrs) copy.attrs.set(k, v);
    copy.value = this.value;
    copy.hidden = this.hidden;
    copy.disabled = this.disabled;
    copy.checked = this.checked;
    copy.text = this.text;
    if (deep) {
      for (const child of this.children) copy.append(child.cloneNode(true));
      if (this.content) copy.content = this.content.cloneNode(true);
    }
    return copy;
  }

  removeAttribute(name: string): void {
    this.attrs.delete(name);
  }

  addEventListener(type: string, fn: (event: FakeEvent) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  /** Fires `type` at this element, then (as every event here bubbles) at each ancestor in turn. */
  dispatch(type: string): void {
    const event: FakeEvent = { type, target: this };
    for (let el: FakeEl | null = this; el; el = el.parent) {
      for (const fn of el.listeners.get(type) ?? []) fn(event);
    }
  }
  /**
   * A click as a visitor makes one: a disabled control does nothing. On a checkbox, as in the
   * browser, the tick flips first, then `click`, then `input`, then `change`, each bubbling up
   * (so a form's `input` listener runs before the checkbox's own `change` listener).
   */
  click(): void {
    if (this.disabled) return;
    const checkbox = this.tag === 'input' && this.attrs.get('type') === 'checkbox';
    if (checkbox) this.checked = !this.checked;
    this.dispatch('click');
    if (checkbox) {
      this.dispatch('input');
      this.dispatch('change');
    }
  }
  /** As in the browser: a disabled control cannot take focus, so focus stays where it was. */
  focus(): void {
    if (this.disabled) return;
    this.doc.activeElement = this;
  }
}

/** The page: a root to hold the markup, id lookup across it, element creation and the focused element. */
export class FakeDocument {
  readonly body: FakeEl;
  activeElement: FakeEl | null = null;
  constructor() {
    this.body = new FakeEl('body', this);
  }
  getElementById(id: string): FakeEl | null {
    return this.body.descendants().find((el) => el.id === id) ?? null;
  }
  createElement(tag: string): FakeEl {
    return new FakeEl(tag, this);
  }
}

/** Reads plain HTML (tags, attributes, text, comments) into fake elements; a `<template>`'s children go into its content. */
export function parseHtml(doc: FakeDocument, html: string): FakeEl[] {
  const top = new FakeEl('#fragment', doc);
  const stack: FakeEl[] = [top];
  const token = /<!--[\s\S]*?-->|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:\s+[^\s=>/]+(?:="[^"]*")?)*)\s*(\/?)>|([^<]+)/g;
  for (const m of html.matchAll(token)) {
    const [whole, close, open, attrs, selfClose, text] = m;
    const parent = stack.at(-1) as FakeEl;
    if (whole.startsWith('<!--')) continue;
    if (text !== undefined) {
      parent.addText(text.replaceAll('&amp;', '&'));
    } else if (close !== undefined) {
      // Closing a template also closes its content fragment, which sits above it on the stack.
      const at = stack.map((el) => el.tag).lastIndexOf(close.toLowerCase());
      if (at <= 0) throw new Error(`unmatched </${close}>`);
      stack.length = at;
    } else if (open !== undefined) {
      const el = new FakeEl(open.toLowerCase(), doc);
      for (const [, name, value] of (attrs ?? '').matchAll(/([^\s=>/]+)(?:="([^"]*)")?/g)) el.attrs.set(name as string, value ?? '');
      el.hidden = el.attrs.has('hidden');
      el.disabled = el.attrs.has('disabled');
      el.value = el.attrs.get('value') ?? '';
      parent.append(el);
      if (el.tag === 'template') {
        el.content = new FakeEl('#fragment', doc);
        stack.push(el, el.content);
      } else if (!VOID.has(el.tag) && selfClose !== '/') {
        stack.push(el);
      }
    }
  }
  return [...top.children];
}

/** A page's rows, as mountSchoolRows takes them (ids, boxes, labels): /model's unless a test passes another. */
export type RowsConfig = Omit<SchoolRowsOptions, 'onChange' | 'onRemove'>;

/** The `<fieldset>` in `text` that holds the rows' container, or null when `text` has none. */
export function rowsFieldset(text: string, config: RowsConfig = MODEL_SCHOOL_ROWS): string | null {
  const at = text.indexOf(`id="${config.container}"`);
  if (at < 0) return null;
  const start = text.lastIndexOf('<fieldset', at);
  const end = text.indexOf('</fieldset>', at);
  if (start < 0 || end < 0) throw new Error('the small-school rows are not inside a fieldset');
  return text.slice(start, end + '</fieldset>'.length);
}

/** A fake page holding `html`, with the rows mounted on it as the page (by default /model) mounts them. */
export function mountedPage(html: string, config: RowsConfig = MODEL_SCHOOL_ROWS): { doc: FakeDocument; rows: SchoolRows; changes: () => number } {
  const doc = new FakeDocument();
  doc.body.append(...parseHtml(doc, html));
  let changes = 0;
  const rows = mountSchoolRows(doc as unknown as RowsDocument, { ...config, onChange: () => changes++ });
  return { doc, rows, changes: () => changes };
}

/**
 * The ids of the boxes the page script makes from `text` (a page or a panel of it) when every row is
 * added: the inputs and selects inside the rows' container after `ensureRows(SMALL_SCHOOL_CAP)`, in
 * page order. Empty when `text` holds no rows' container.
 */
export function madeRowBoxIds(text: string, config: RowsConfig = MODEL_SCHOOL_ROWS): string[] {
  const fieldset = rowsFieldset(text, config);
  if (fieldset === null) return [];
  const { doc, rows } = mountedPage(fieldset, config);
  rows.ensureRows(SMALL_SCHOOL_CAP);
  const container = doc.getElementById(config.container);
  return (container?.descendants() ?? []).filter((el) => el.tag === 'input' || el.tag === 'select').map((el) => el.id);
}
