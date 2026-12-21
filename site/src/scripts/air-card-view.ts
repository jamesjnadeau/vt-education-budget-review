/**
 * Draws the AIR card (components/AirCard.astro) from `buildAirCardModel`. Thin on purpose: every word and every
 * decision is in scripts/air-card.ts; this fills the markup's containers and reads the six typed boxes.
 *
 * Markup contract, inside `#air-card`: `[data-air-heading]`, `[data-air-intro]`, `[data-air-why]`,
 * `[data-air-detail]` (hidden until a district is loaded), `[data-air-district]`, `[data-air-counts]` (a tbody),
 * six `input[data-air-typed]` with ids air-sped-low, air-sped-medium, air-sped-high, air-sped-very-high,
 * air-cte-standard, air-cte-high, `[data-air-error-for=<id>]`, `[data-air-result]`, `[data-air-missing]`,
 * `[data-air-departures]`.
 */

import type { AirTypedCounts, DeflatorRecord, ParameterSet } from '@vt-budget/model';

import { buildAirCardModel, type AirCardModel, type AirTable } from './air-card.ts';
import type { CombinerData } from './combiner-view.ts';

export const AIR_TYPED_IDS = [
  'air-sped-low',
  'air-sped-medium',
  'air-sped-high',
  'air-sped-very-high',
  'air-cte-standard',
  'air-cte-high',
] as const;

/** A typed box as a count: empty or not a number of 0 or more is null; `invalid` says which it was. */
export function readTyped(text: string): { value: number | null; invalid: boolean } {
  const t = text.trim();
  if (t === '') return { value: null, invalid: false };
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? { value: n, invalid: false } : { value: null, invalid: true };
}

/** The six boxes' text, in AIR_TYPED_IDS order, as the engine's typed counts. */
export function typedCountsFrom(texts: readonly string[]): AirTypedCounts {
  const v = (i: number): number | null => readTyped(texts[i] ?? '').value;
  return { sped: [v(0), v(1), v(2), v(3)], cteStandard: v(4), cteHigh: v(5) };
}

export interface AirCardDeps {
  readonly data?: CombinerData;
  readonly table?: AirTable;
  readonly set: ParameterSet | null;
  readonly series: DeflatorRecord | null;
}

export interface AirCardView {
  setEntity(entity: string | null): void;
  /** The model last drawn, for tests and the report. */
  model(): AirCardModel;
}

function fill(root: ParentNode, selector: string, text: string): void {
  const el = root.querySelector(selector);
  if (el) el.textContent = text;
}

export function mountAirCard(root: HTMLElement, deps: AirCardDeps): AirCardView {
  let entity: string | null = null;
  let last = buildAirCardModel({ entity, ...deps });
  const boxes = AIR_TYPED_IDS.map((id) => root.querySelector<HTMLInputElement>(`#${id}`));

  const draw = (): void => {
    const texts = boxes.map((b) => b?.value ?? '');
    boxes.forEach((b, i) => {
      if (!b) return;
      const bad = readTyped(texts[i] ?? '').invalid;
      b.setAttribute('aria-invalid', bad ? 'true' : 'false');
      const err = root.querySelector<HTMLElement>(`[data-air-error-for="${b.id}"]`);
      if (err) err.hidden = !bad;
    });
    const m = buildAirCardModel({ entity, ...deps, typed: typedCountsFrom(texts) });
    last = m;
    fill(root, '[data-air-heading]', m.heading);
    fill(root, '[data-air-intro]', m.intro);
    const why = root.querySelector<HTMLElement>('[data-air-why]');
    if (why) {
      why.textContent = m.why ?? '';
      why.hidden = m.why === null;
    }
    const detail = root.querySelector<HTMLElement>('[data-air-detail]');
    if (detail) detail.hidden = m.state === 'no_district';
    fill(root, '[data-air-district]', m.districtLabel ?? '');
    const counts = root.querySelector('[data-air-counts]');
    if (counts) {
      counts.replaceChildren(
        ...m.counts.map((c) => {
          const tr = document.createElement('tr');
          const th = document.createElement('th');
          th.scope = 'row';
          th.textContent = c.label;
          const td = document.createElement('td');
          td.className = 'numeric';
          td.textContent = c.value === null ? 'not published' : c.value.toLocaleString('en-US', { maximumFractionDigits: 2 });
          tr.append(th, td);
          return tr;
        }),
      );
    }
    fill(root, '[data-air-result]', m.paymentLine ?? '');
    fill(
      root,
      '[data-air-missing]',
      m.missing.length === 0 || m.payment === null ? '' : `Left out because we do not have them: ${m.missing.join('; ')}.`,
    );
    const list = root.querySelector('[data-air-departures]');
    if (list) {
      list.replaceChildren(
        ...m.departures.map((line) => {
          const li = document.createElement('li');
          li.textContent = line;
          return li;
        }),
      );
    }
  };

  for (const b of boxes) b?.addEventListener('input', draw);
  draw();
  return {
    setEntity(next) {
      entity = next === '' ? null : next;
      draw();
    },
    model: () => last,
  };
}
