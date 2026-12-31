import { CompoundCondition, type Condition, FieldCondition } from '@ucast/core';
import { and, eq, or, within } from '@ucast/sql';
import { createDrizzleInterpreter } from '@ucast/sql/drizzle-orm/v0.x';
import { getTableColumns, type SQL, sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import type { AskedQuestion } from '../../domain/permissions/permission-question';
import type {
  PermissionFilterInput,
  ToColumnConditionInput,
  ToRowConditionInput,
  UnusableConditionInput,
} from './permission-filter.types';

/** All the library's conditions can say. Any other operator throws. */
const OPERATORS = { and, or, eq, in: within };

const isValue = (value: unknown): boolean =>
  ['string', 'number', 'boolean'].includes(typeof value);

const unusable = ({ permission, why }: UnusableConditionInput): Error =>
  new Error(`${permission} can't filter a list: ${why}`);

/** One field's condition, or null for a list of no values, which none matches. */
function toColumnCondition({
  permission,
  column,
  requirement,
}: ToColumnConditionInput): Condition | null {
  if (isValue(requirement)) {
    return new FieldCondition('eq', column, requirement);
  }
  const isOneWord =
    typeof requirement === 'object' &&
    requirement !== null &&
    Object.keys(requirement).length === 1;
  if (isOneWord && 'isEmpty' in requirement && requirement.isEmpty === true) {
    return new FieldCondition('eq', column, null);
  }
  if (isOneWord && 'in' in requirement && Array.isArray(requirement.in)) {
    const { in: values } = requirement;
    if (values.length === 0) return null;
    if (values.every(isValue)) return new FieldCondition('in', column, values);
  }
  throw unusable({
    permission,
    why: 'a condition has a form it does not know',
  });
}

/**
 * One held condition over the table's columns, or null when no row can match. A
 * field left out would show more rows, so one it can't place throws.
 */
function toRowCondition({
  permission,
  condition,
  table,
  columnOf,
}: ToRowConditionInput): Condition | null {
  const tableColumns = getTableColumns(table);
  const fields = Object.entries(condition);
  if (fields.length === 0) {
    throw unusable({ permission, why: 'a condition names no field' });
  }
  const parts = fields.map(([field, requirement]) => {
    const column = columnOf.get(field);
    if (!column) {
      throw unusable({ permission, why: `no column is named for ${field}` });
    }
    // The interpreter would quote an unknown name as if it were a column.
    if (!Object.hasOwn(tableColumns, column)) {
      throw unusable({ permission, why: `the table has no column ${column}` });
    }
    return toColumnCondition({ permission, column, requirement });
  });
  const matchable = parts.filter((part) => part !== null);
  return matchable.length === parts.length
    ? new CompoundCondition('and', matchable)
    : null;
}

/**
 * The rows of one table over which the caller holds a permission, for the
 * `where`, the join or the count of a list: exactly the rows the gatekeeper
 * would allow one by one. The only place that turns conditions into SQL.
 *
 * Nothing held is `false`: an empty list, never an unfiltered one. A condition it
 * can't write in full throws before any query is sent.
 */
export function permissionFilter<
  TTable extends PgTable,
  TQuestion extends AskedQuestion,
>({
  access,
  permission,
  table,
  columns,
}: PermissionFilterInput<TTable, TQuestion>): SQL<boolean> {
  const columnOf = new Map<string, string>(Object.entries(columns));
  const rowConditions = access
    .conditionsFor({ permission })
    .map((condition) =>
      toRowCondition({ permission, condition, table, columnOf }),
    )
    .filter((condition) => condition !== null);
  if (rowConditions.length === 0) return sql<boolean>`false`.mapWith(Boolean);

  const schema: Record<'rows', PgTable> = { rows: table };
  const interpret = createDrizzleInterpreter({ schema }, OPERATORS);
  const anyOfThem = new CompoundCondition('or', rowConditions);
  const predicate = interpret(anyOfThem, 'rows');
  // Wrapped on purpose: in a select from one table drizzle drops the table name
  // of a column that sits directly in a select-list fragment, not of one deeper.
  // @ucast/sql nests its columns already; this doesn't rely on it.
  return sql<boolean>`${predicate}`.mapWith(Boolean);
}
