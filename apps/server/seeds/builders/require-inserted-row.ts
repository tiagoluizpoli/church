export interface RequireInsertedRowInput<TRow> {
  rows: TRow[];
  description: string;
}

/** A single-row `insert … returning` result, or a named failure instead of `undefined`. */
export function requireInsertedRow<TRow>({
  rows,
  description,
}: RequireInsertedRowInput<TRow>): TRow {
  const [row] = rows;
  if (!row) {
    throw new Error(`Seed builder failed to insert ${description}.`);
  }
  return row;
}

export interface RequireInsertedRowsInput<TRow> {
  rows: TRow[];
  expected: number;
  description: string;
}

/** A multi-row `insert … returning` result that wrote every row it was given. */
export function requireInsertedRows<TRow>({
  rows,
  expected,
  description,
}: RequireInsertedRowsInput<TRow>): TRow[] {
  if (rows.length !== expected) {
    throw new Error(
      `Seed builder inserted ${rows.length} of ${expected} ${description}.`,
    );
  }
  return rows;
}
