/**
 * The student-counts switch (StudentSource.astro), read and drawn. Thin: what it
 * should show is `sourceState` (student-projection.ts). When there is no
 * projection for what is loaded, it goes back to today's counts, says why, and
 * stays there until the reader picks the projection again.
 */
import { sourceState, type ProjectionOffer } from './student-projection.ts';

type Offer = Extract<ProjectionOffer, { ok: true }>;

export interface StudentSource {
  /** Redraw for what is loaded now, and give the projection to use, or null for today's counts. */
  sync(): Offer | null;
  /** Set the switch, as a link does. */
  select(projected: boolean): void;
  isProjected(): boolean;
}

/** Null when the page has no switch (`/model/`). `noteNow`: a line to show while the projection is on. */
export function studentSource(root: ParentNode, offerNow: () => ProjectionOffer, noteNow: () => string = () => ''): StudentSource | null {
  const box = root.querySelector<HTMLElement>('[data-student-source]');
  const today = box?.querySelector<HTMLInputElement>('input[value="today"]');
  const projected = box?.querySelector<HTMLInputElement>('input[value="projected"]');
  const status = box?.querySelector<HTMLElement>('[data-student-source-status]');
  if (!today || !projected || !status) return null;
  const select = (on: boolean): void => {
    projected.checked = on;
    today.checked = !on;
  };
  return {
    sync() {
      const next = sourceState(projected.checked, offerNow());
      if (projected.checked !== next.projected) select(next.projected);
      projected.disabled = next.disabled;
      // A live region: write only a change, so it is read once.
      const words = next.projected ? noteNow() : next.status;
      if (status.textContent !== words) status.textContent = words;
      return next.offer;
    },
    select,
    isProjected: () => projected.checked && !projected.disabled,
  };
}
