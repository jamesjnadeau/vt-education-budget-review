import type { InputEstimate } from '@vt-budget/model';

import type { PageId } from '../../lib/track.ts';
import type { Mode } from '../adjusted-mode.ts';
import type { ModelComputed } from '../model-compute.ts';
import type { Scenario } from '../share-link.ts';
import type { StateLoad } from '../state-parts.ts';

export type CellStyle =
  | 'title'
  | 'heading'
  | 'column_head'
  | 'label'
  | 'entry'
  | 'law'
  | 'data'
  | 'result'
  | 'note'
  | 'warning';

export type CellFormat = 'text' | 'students' | 'dollars' | 'rate' | 'ratio' | 'weight' | 'plain';

export interface Cell {
  readonly style: CellStyle;
  /** Default 'text'. */
  readonly format?: CellFormat;
  /** Unique in the workbook; what `{id}` in a formula names. */
  readonly id?: string;
  /** An entry's or law number's value, or a formula's stored value. */
  readonly value?: string | number | null;
  /** No leading "="; `{id}` references. */
  readonly formula?: string;
  /** Names from nodeIndex this cell stands for. */
  readonly nodes?: readonly string[];
}

export type Row = readonly (Cell | null)[];

export interface Sheet {
  readonly name: string;
  readonly widths: readonly number[];
  readonly rows: readonly Row[];
}

export interface Workbook {
  readonly sheets: readonly Sheet[];
}

/** What one workbook is built from: the page's own run and the boxes it used. */
export interface WorkbookInput {
  readonly page: PageId;
  readonly mode: Mode;
  readonly computed: ModelComputed;
  /** Box texts by DOM id. */
  readonly scenario: Scenario;
  readonly estimates: ReadonlyMap<string, InputEstimate>;
  readonly filled: ReadonlySet<string>;
  /** Only when in effect. */
  readonly stateLoad: StateLoad | null;
  readonly districtName: string | null;
  readonly yearStatus: string;
  readonly link: string;
  /** YYYY-MM-DD. */
  readonly madeOn: string;
  readonly includeCompare: boolean;
}
