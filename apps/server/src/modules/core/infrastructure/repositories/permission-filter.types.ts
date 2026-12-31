import type { ministry } from '@church/db';
import type { FieldRequirement, HeldCondition } from '@lunalabs/permissions';
import type { AnyPgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { CorePermissionQuestion } from '../../domain/permissions/core-access';
import type {
  AskedQuestion,
  ListAccess,
} from '../../domain/permissions/permission-question';

type ColumnsOf<TTable extends PgTable> = TTable['_']['columns'];

/** The table's own names for the columns of this type. */
type ColumnKey<TColumns, TColumn> = {
  [TKey in keyof TColumns & string]: TColumns[TKey] extends TColumn
    ? TKey
    : never;
}[keyof TColumns & string];

/** A Ministry's own row, under any alias: the alias drops the table's name. */
type MinistryKey<TColumns> = keyof ColumnsOf<
  typeof ministry
> extends keyof TColumns
  ? 'id'
  : ColumnKey<TColumns, AnyPgColumn<{ data: string; name: 'ministry_id' }>>;

/**
 * Which columns of the table carry the Church and the Ministry, by the names its
 * schema gives them. Another table's column, or one of something else, doesn't
 * compile.
 */
export interface ScopeColumns<TTable extends PgTable> {
  churchId: ColumnKey<
    ColumnsOf<TTable>,
    AnyPgColumn<{ data: string; name: 'church_id' }>
  >;
  ministryId: MinistryKey<ColumnsOf<TTable>>;
}

export interface PermissionFilterInput<
  TTable extends PgTable,
  TQuestion extends AskedQuestion = CorePermissionQuestion,
> extends ListAccess<TQuestion> {
  /** The table as the query names it: its alias, when it has one. */
  table: TTable;
  columns: ScopeColumns<TTable>;
}

export interface ToRowConditionInput {
  permission: string;
  condition: HeldCondition;
  table: PgTable;
  /** The table's own name for the column that carries each field. */
  columnOf: ReadonlyMap<string, string>;
}

export interface ToColumnConditionInput {
  permission: string;
  column: string;
  requirement: FieldRequirement;
}

export interface UnusableConditionInput {
  permission: string;
  why: string;
}
