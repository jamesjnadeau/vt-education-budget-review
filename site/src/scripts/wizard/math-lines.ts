/**
 * The line from the box a reader is in to the math rows that use it.
 *
 * `linePath` is pure and tested. `drawLines` and `clearLines` are the DOM part:
 * one SVG laid over the two columns, drawn from the boxes' and rows' positions
 * on screen, so the caller redraws it after a scroll or a resize.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

/** A class on the one SVG, so the stylesheet can place it and a phone layout can hide it. */
const LINES_CLASS = 'wizard-lines';

/** How far left of a row the line stops, and how far down from the row's top. */
const STOP_BEFORE_ROW = 12;
const DOWN_INTO_ROW = 16;

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** A curve from (x1, y1) to (x2, y2) that leaves and arrives level. */
export function linePath(x1: number, y1: number, x2: number, y2: number): string {
  const mid = (x1 + x2) / 2;
  const [ax, ay, bx, by, mx] = [x1, y1, x2, y2, mid].map(round1);
  return `M${ax},${ay} C${mx},${ay} ${mx},${by} ${bx},${by}`;
}

function layer(cols: HTMLElement): SVGSVGElement {
  const found = cols.querySelector<SVGSVGElement>(`:scope > svg.${LINES_CLASS}`);
  if (found) return found;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', LINES_CLASS);
  svg.setAttribute('aria-hidden', 'true');
  cols.append(svg);
  return svg;
}

function dot(svg: SVGSVGElement, x: number, y: number): void {
  const circle = document.createElementNS(SVG_NS, 'circle');
  circle.setAttribute('cx', String(round1(x)));
  circle.setAttribute('cy', String(round1(y)));
  circle.setAttribute('r', '4');
  circle.setAttribute('fill', 'var(--gold-dark)');
  svg.append(circle);
}

/** Draw a line from the right edge of `box` to each of `rows`, all inside `cols`. */
export function drawLines(cols: HTMLElement, box: HTMLElement, rows: readonly HTMLElement[]): void {
  const svg = layer(cols);
  svg.replaceChildren();
  const area = cols.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  if (rows.length === 0 || (b.width === 0 && b.height === 0)) return;
  const x1 = b.right - area.left;
  const y1 = b.top + b.height / 2 - area.top;
  for (const row of rows) {
    const r = row.getBoundingClientRect();
    const x2 = r.left - area.left - STOP_BEFORE_ROW;
    const y2 = r.top - area.top + DOWN_INTO_ROW;
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', linePath(x1, y1, x2, y2));
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'var(--gold-dark)');
    path.setAttribute('stroke-width', '2.5');
    path.setAttribute('stroke-linecap', 'round');
    svg.append(path);
    dot(svg, x2, y2);
  }
  dot(svg, x1, y1);
}

/** Take the line away (the SVG stays, empty). */
export function clearLines(cols: HTMLElement): void {
  cols.querySelector(`:scope > svg.${LINES_CLASS}`)?.replaceChildren();
}
