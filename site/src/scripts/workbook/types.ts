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
