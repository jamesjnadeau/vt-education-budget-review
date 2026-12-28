import { existsSync, readFileSync } from 'node:fs';
import { parse, type DefaultTreeAdapterTypes as Tree } from 'parse5';
import { describe, expect, it } from 'vitest';
import type { TimelineDoc } from '../../../tools/src/timeline/timeline.ts';

const dist = new URL('../../dist/', import.meta.url);
const timelinePath = 'timeline/index.html';
const read = (path: string) => new URL(path, dist);
const attr = (node: Tree.Element, name: string) => node.attrs.find((a) => a.name === name)?.value;
const direct = (node: Tree.ParentNode) => node.childNodes.filter((child): child is Tree.Element => 'tagName' in child);
const descendants = (node: Tree.ParentNode): Tree.Element[] => direct(node).flatMap((child) => [child, ...descendants(child)]);
const plain = (node: Tree.ParentNode): string => node.childNodes.map((child) =>
  'value' in child ? child.value : 'childNodes' in child ? plain(child) : '',
).join('');
const text = (node: Tree.ParentNode) => plain(node).replace(/\s+/g, ' ').trim();
const byId = (node: Tree.ParentNode, id: string) => descendants(node).filter((child) => attr(child, 'id') === id);
const hasClass = (node: Tree.Element, cls: string) => attr(node, 'class')?.split(/\s+/).includes(cls);
const data = (node: Tree.ParentNode, name: string) => descendants(node).filter((child) => attr(child, `data-${name}`) !== undefined);
const hidden = (node: Tree.Element) => attr(node, 'hidden') !== undefined;
const anchors = (node: Tree.ParentNode) => descendants(node).filter((child) => child.tagName === 'a');

function built(path: string) {
  expect(existsSync(read(path)), `Missing built page: ${path}`).toBe(true);
  return parse(readFileSync(read(path), 'utf8'));
}

function generated() {
  return JSON.parse(readFileSync(new URL('../generated/act170-timeline.json', import.meta.url), 'utf8')) as TimelineDoc;
}

function cards(page: Tree.ParentNode) {
  return descendants(page).filter((node) => node.tagName === 'article' && hasClass(node, 'tl-card'));
}

// Typechecking can create dist/types without an Astro build. A built home page
// proves this is a site build, even if the timeline itself is missing.
describe.skipIf(!existsSync(read('index.html')))('built Act 170 timeline', () => {
  it('renders all 34 promise cards with stable IDs and readable status text', () => {
    const page = built(timelinePath);
    expect(cards(page)).toHaveLength(34);
    expect(cards(page).map((card) => attr(card, 'id')).sort()).toEqual(generated().promises.map((p) => p.id).sort());
    for (const card of cards(page)) {
      const badges = data(card, 'status');
      expect(badges).toHaveLength(1);
      expect(text(badges[0]!)).toMatch(/^(Done|Done late|Done, date not known|Coming up|Partly done|Due, not checked since|Not found yet|Dropped|Not needed)$/);
    }
  });

  it('keeps the public-only caveat on every contract card', () => {
    const page = built(timelinePath);
    const contracts = generated().promises.filter((p) => p.kind === 'contract');
    expect(contracts).toHaveLength(4);
    for (const { id } of contracts) {
      expect(text(byId(page, id)[0]!)).toContain('This was due to AOE, not to the public. We can’t tell from public records whether AOE has it.');
    }
  });

  it('renders cards, month headings, meeting folds and the single marker as direct siblings', () => {
    const page = built(timelinePath);
    const timeline = byId(page, 'timeline')[0]!;
    const children = direct(timeline);
    const [today] = byId(page, 'today');
    expect(byId(page, 'today')).toHaveLength(1);
    expect(today?.tagName).toBe('section');
    expect(children).toContain(today);
    const withoutMarker = children.filter((c) => c !== today);
    const months = withoutMarker.filter((el) => el.tagName === 'h2' && hasClass(el, 'tl-month'));
    expect(months.map((el) => attr(el, 'data-month'))).toEqual([...new Set(months.map((el) => attr(el, 'data-month')))].sort());
    const november = months.find((el) => attr(el, 'data-month') === '2026-11');
    expect(november).toBeDefined();
    const novFold = withoutMarker[withoutMarker.indexOf(november!) + 1]!;
    expect(novFold.tagName).toBe('details');
    expect(hasClass(novFold, 'tl-meetings')).toBe(true);
    expect(attr(novFold, 'open')).toBeUndefined();
    expect(withoutMarker[withoutMarker.indexOf(novFold) + 1]?.tagName).toBe('h2');
    expect(withoutMarker.filter((el) => hasClass(el, 'tl-card'))).toEqual(cards(page));
    expect(cards(page).map((card) => attr(card, 'data-due-end'))).toEqual(cards(page).map((card) => attr(card, 'data-due-end')).sort());
    for (const fold of withoutMarker.filter((el) => hasClass(el, 'tl-meetings'))) {
      expect(fold.tagName).toBe('details');
      expect(withoutMarker[withoutMarker.indexOf(fold) - 1]?.tagName).toBe('h2');
    }
    const isoToday = attr(descendants(today!).find((el) => el.tagName === 'time')!, 'datetime')!;
    expect(isoToday).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const nextCard = cards(page).find((card) => (attr(card, 'data-due-end') ?? '') >= isoToday);
    if (!nextCard) {
      expect(children.at(-1)).toBe(today);
    } else {
      const previousMonth = months.findLast((month) => children.indexOf(month) < children.indexOf(nextCard))!;
      const firstInMonth = withoutMarker.slice(withoutMarker.indexOf(previousMonth) + 1).find((el) => el.tagName === 'article');
      expect(children[children.indexOf(today!) + 1]).toBe(firstInMonth === nextCard ? previousMonth : nextCard);
    }
  });

  it('ships build-day lists, both note variants and the data for browser updates', () => {
    const page = built(timelinePath);
    const [today] = byId(page, 'today');
    const [date] = data(today!, 'today');
    expect(text(date!)).not.toBe('');
    expect(text(today!)).toContain('Act 170 timeline');
    expect(text(today!)).toContain(`Today: ${text(date!)}`);
    const top = anchors(today!).find((a) => attr(a, 'href')?.startsWith('#'))!;
    expect(byId(page, attr(top, 'href')!.slice(1))).toHaveLength(1);
    const noscript = descendants(page).find((el) => el.tagName === 'noscript');
    expect(text(noscript!)).toBe(`This page was made on ${text(date!)}. Dates after that may be out of date.`);

    const renderedCards = cards(page);
    const statusText = (card: Tree.Element) => text(data(card, 'status')[0]!);
    const past = renderedCards.filter((card) => ['Partly done', 'Due, not checked since', 'Not found yet'].includes(statusText(card)));
    const coming = renderedCards.filter((card) => statusText(card) === 'Coming up');
    const next = coming.filter((card) => attr(card, 'data-due-end') === attr(coming[0]!, 'data-due-end'));
    for (const [hook, shown] of [['past-due', past], ['next', next]] as const) {
      const rows = data(data(today!, hook)[0]!, 'for');
      expect(rows.map((li) => attr(li, 'data-for'))).toEqual(renderedCards.map((card) => attr(card, 'id')));
      expect(rows.filter((li) => !hidden(li)).map((li) => attr(li, 'data-for'))).toEqual(shown.map((card) => attr(card, 'id')));
      for (const li of rows) {
        expect(li.tagName).toBe('li');
        expect(attr(anchors(li)[0]!, 'href')).toBe(`#${attr(li, 'data-for')}`);
      }
    }
    expect(hidden(data(today!, 'none-past-due')[0]!)).toBe(past.length > 0);
    for (const card of renderedCards) {
      const notFound = descendants(card).find((el) => el.tagName === 'p' && text(el).startsWith('We had not found it as of '))!;
      const unchecked = descendants(card).find((el) => el.tagName === 'p' && text(el).startsWith('This came due after we last checked, on '))!;
      expect(hidden(notFound)).toBe(statusText(card) !== 'Not found yet');
      expect(hidden(unchecked)).toBe(statusText(card) !== 'Due, not checked since');
    }
    const [script] = byId(page, 'timeline-data');
    expect(script?.tagName).toBe('script');
    expect(attr(script!, 'type')).toBe('application/json');
    const payload = JSON.parse(plain(script!)) as { id: string }[];
    expect(payload.sort((a, b) => a.id.localeCompare(b.id))).toEqual(generated().promises
      .map(({ id, due, later_dues, outcome, done_on, checked_on }) => ({ id, due, later_dues, outcome, done_on, checked_on }))
      .sort((a, b) => a.id.localeCompare(b.id)));
  });

  it('keeps reviewed outcome wording and source locators, and links the separate frameworks', () => {
    const page = built(timelinePath);
    const { promises, sources } = generated();
    for (const promise of promises) {
      const [card] = byId(page, promise.id);
      if (promise.what_happened) expect(text(card!)).toContain(promise.what_happened.replaceAll("We can't tell from public records whether AOE has it.", 'We can’t tell from public records whether AOE has it.'));
      if (promise.applies_if) expect(text(card!)).toContain(promise.applies_if);
      for (const cite of [promise.promised, ...promise.evidence]) {
        const source = sources.find((s) => s.id === cite.source)!;
        expect(anchors(card!).some((a) => attr(a, 'href') === source.url && text(a) === source.title)).toBe(true);
        if (cite.where) expect(text(card!)).toContain(cite.where);
      }
      for (const id of promise.related) expect(anchors(card!).map((a) => attr(a, 'href'))).toContain(`#${id}`);
    }
    const [first] = byId(page, 'first-meetings');
    const folds = direct(first!).filter((el) => el.tagName === 'details');
    expect(folds).toHaveLength(1);
    expect(anchors(folds[0]!).map((a) => attr(a, 'href'))).toEqual(promises.find((p) => p.id === 'first-meetings')?.groups?.map((g) => g.source_url));
  });

  it('ships the page title, lede, today anchor and YAML edit link', () => {
    const page = built(timelinePath);
    const elements = descendants(page);
    expect(text(elements.find((el) => el.tagName === 'title')!)).toBe('Act 170 timeline | Vermont School Budgets');
    expect(elements.filter((el) => el.tagName === 'h1').map(text)).toEqual(['Act 170 timeline']);
    expect(text(elements.find((el) => hasClass(el, 'lede'))!)).toBe('What was promised about school mergers, and what happened.');
    expect(anchors(page).some((el) => attr(el, 'href') === '#today' && text(el) === 'Go to today')).toBe(true);
    expect(attr(anchors(page).find((el) => text(el) === 'Suggest an edit to this page.')!, 'href')).toMatch(/\/registry\/act170-timeline\.yaml$/);
  });

  it.each(['groupings/index.html', 'groupings/1/tracker/index.html'])('links to the timeline in the body of %s', (path) => {
    const [main] = byId(built(path), 'main');
    expect(anchors(main!).some((link) => attr(link, 'href') === '/timeline/')).toBe(true);
  });
});
