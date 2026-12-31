export interface LimitedRunInput<Row> {
  /** Once this long has passed, no further row starts. */
  limitMs: number;
  /** Where the run before stopped; undefined to start from the front. */
  after: Row | undefined;
  /** The next batch after a row, in one fixed order; empty past the last. */
  list: (after: Row | undefined) => Promise<Row[]>;
  /** One row's work. It keeps its own failure: a throw ends the run. */
  handle: (row: Row) => Promise<void>;
}
