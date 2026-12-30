import { existsSync, readFileSync } from 'node:fs';
import { parse, type DefaultTreeAdapterTypes as Tree } from 'parse5';
import { describe, expect, it } from 'vitest';
import type { TimelineDoc } from '../../../tools/src/timeline/timeline.ts';
import { dueText } from './timeline.ts';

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

  it.each([
    ['hire-facilitators', 'Done, date not known'], // A September completion may be later than September 1.
    ['form-groups', 'Done'], // The September 25 release predates the October 15 deadline.
  ])('shows the exact status for %s irrespective of the build date', (id, label) => {
    const [card] = byId(built(timelinePath), id);
    expect(data(card!, 'status').map(text)).toEqual([label]);
  });

  it('shows the promised season, not an invented month, when a source names only a season', () => {
    const [card] = byId(built(timelinePath), 'board-practice-run');
    expect(text(card!)).toContain('Due: Spring 2027');
    expect(text(card!)).not.toContain('June 2027');
  });

  it('says that the page covers only the merger work in Act 170', () => {
    const [main] = byId(built(timelinePath), 'main');
    expect(text(main!)).toContain('This page covers only the school merger work in the law.');
  });

  it('names the VTLC as the hiring party while keeping the date set by law', () => {
    const [card] = byId(built(timelinePath), 'hire-facilitators');
    expect(text(card!)).toContain('Date set by Vermont Legislature in a law. Who does the work: Vermont Learning Collaborative (VTLC).');
  });

  it('shows the exact public-only caveat once per contract, separately from any outcome', () => {
    const page = built(timelinePath);
    const contracts = generated().promises.filter((p) => p.kind === 'contract');
    const caveat = 'This was due to AOE, not to the public. We can’t tell from public records whether AOE has it.';
    expect(contracts).toHaveLength(4);
    for (const { id } of contracts) {
      const [card] = byId(page, id);
      const paragraphs = direct(card!).filter((el) => el.tagName === 'p').map(text);
      expect(text(card!).split(caveat), id).toHaveLength(2);
      expect(paragraphs.filter((line) => line.includes(caveat)), id).toEqual([`Contract delivery: ${caveat}`]);
    }
  });

  // These contract duties were due to AOE, not the public. The first edition shows no outcome for them;
  // when the registry gains a sourced outcome, the card must show exactly that, and nothing otherwise.
  it.each(['calculator-to-aoe', 'staffing-tools-to-aoe', 'tool-training'])('shows a contract outcome only when the registry has one: %s', (id) => {
    const promise = generated().promises.find((p) => p.id === id)!;
    const [card] = byId(built(timelinePath), id);
    const outcome = direct(card!).filter((el) => el.tagName === 'p').map(text).find((line) => line.startsWith('What happened:'));
    if (promise.what_happened === null) expect(outcome).toBeUndefined();
    else expect(outcome).toBe(`What happened: ${promise.what_happened.replace(/\s+/g, ' ').trim()}`);
  });

  it.each([
    ['fiscal-agents', 'supervisory union (a shared office for school districts)', 'as fiscal agent'],
    ['plan-baseline', 'what schools are like now', 'an asset map'],
    ['staffing-tools-to-aoe', 'for staffing and school resources', 'Staffing matrix'],
  ])('uses plain words for the duty on %s', (id, expected, jargon) => {
    const [card] = byId(built(timelinePath), id);
    expect(text(card!).toLowerCase()).toContain(expected);
    expect(text(card!).toLowerCase()).not.toContain(jargon.toLowerCase());
  });

  // The wording of these two cards is pinned on the December 28 first edition in
  // tools/src/validate/act170-timeline.real.test.ts. Here the built card must show whatever the
  // registry says now, because the timeline update job changes outcomes, text and checked dates.
  it.each(['facilitation-grant', 'name-members'])('renders the evidence limits on %s from the data, without repeating the checked date', (id) => {
    const promise = generated().promises.find((p) => p.id === id)!;
    const [card] = byId(built(timelinePath), id);
    const outcome = direct(card!).filter((el) => el.tagName === 'p').map(text).find((line) => line.startsWith('What happened:'));
    const checked = dueText(promise.checked_on);
    if (promise.what_happened === null) {
      expect(outcome).toBeUndefined();
    } else {
      expect(outcome).toBe(`What happened: ${promise.what_happened.replace(/\s+/g, ' ').trim()}`);
      expect(outcome).not.toContain(checked);
    }
    // Both notes are always in the HTML; the page hides the one that does not apply.
    expect(data(card!, 'note').find((el) => attr(el, 'data-note') === 'not-found')).toBeDefined();
    expect(direct(card!).some((el) => text(el) === `Checked ${checked}`)).toBe(true);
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
      const notes = data(card, 'note');
      expect(notes.map((note) => attr(note, 'data-note')).sort(), attr(card, 'id')).toEqual(['not-found', 'unchecked']);
      const notFound = notes.find((el) => attr(el, 'data-note') === 'not-found')!;
      const unchecked = notes.find((el) => attr(el, 'data-note') === 'unchecked')!;
      expect(text(notFound)).toMatch(/^We had not found it as of .+\.$/);
      expect(text(unchecked)).toMatch(/^This came due after we last checked, on .+\.$/);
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

  it('lists each cited source once per card without dropping any locators', () => {
    const page = built(timelinePath);
    const { promises, sources } = generated();
    for (const promise of promises) {
      const [card] = byId(page, promise.id);
      const citations = [promise.promised, ...promise.evidence];
      for (const id of new Set(citations.map((cite) => cite.source))) {
        const source = sources.find((s) => s.id === id)!;
        const links = anchors(card!).filter((a) => attr(a, 'href') === source.url && text(a) === source.title);
        expect(links, `${promise.id}: ${id}`).toHaveLength(1);
        const entry = descendants(card!).find((el) => el.tagName === 'li' && direct(el).includes(links[0]!));
        expect(entry).toBeDefined();
        for (const cite of citations.filter((cite) => cite.source === id)) {
          if (cite.where) expect(text(entry!)).toContain(cite.where);
        }
      }
    }
  });

  it('keeps reviewed outcomes, conditions, related promises and first-meeting links', () => {
    const page = built(timelinePath);
    const { promises } = generated();
    for (const promise of promises) {
      const [card] = byId(page, promise.id);
      if (promise.what_happened) expect(text(card!)).toContain(promise.what_happened);
      if (promise.applies_if) expect(text(card!)).toContain(promise.applies_if);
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
