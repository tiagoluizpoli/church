import { sql } from 'drizzle-orm';
import type {
  PersonDataDeclaration,
  PersonDataMark,
} from '@/modules/core/domain/person-data/person-data-declaration';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** The tables that are a Person: a link to one of them leads to a Person (spec #1545, test 1). */
const PERSON_TABLES = new Set(['user', 'volunteer', 'ministry_membership']);
const TEXT_TYPES = new Set(['text', 'character varying', 'character']);
const JSON_TYPES = new Set(['json', 'jsonb']);
/**
 * The one link to a Person that may be marked `stays` (#1545, #1554): the
 * Operator Action's operator, the Platform Operator's User, which can't be
 * deleted. It holds only while the link refuses deletion (`r`, restrict).
 */
const STAYS_LINK = 'operator_action.operator_id';
const STAYS_LINK_ON_DELETE = 'r';

// A type, not an interface: db.execute rows must be a Record.
export type CatalogColumn = {
  table: string;
  column: string;
  dataType: string;
};

export type CatalogLink = {
  table: string;
  column: string;
  references: string;
  /** pg_constraint.confdeltype: `c` is ON DELETE CASCADE. */
  onDelete: string;
  /** False for a `not null` column, which a deletion could never clear. */
  nullable: boolean;
};

/** What the migrated database holds, read from its catalog. */
export interface Catalog {
  tables: string[];
  columns: CatalogColumn[];
  links: CatalogLink[];
}

export interface ReadCatalogInput {
  /** The database, or a transaction that plants a made-up table. */
  db: Pick<AnyDrizzleDb, 'execute'>;
}

export async function readCatalog({ db }: ReadCatalogInput): Promise<Catalog> {
  const tables = await db.execute<{ table: string }>(sql`
    select table_name as "table" from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
    order by table_name`);
  const columns = await db.execute<CatalogColumn>(sql`
    select table_name as "table", column_name as "column", data_type as "dataType"
    from information_schema.columns
    where table_schema = 'public'
    order by table_name, column_name`);
  const links = await db.execute<CatalogLink>(sql`
    select source.relname as "table", attribute.attname as "column",
      target.relname as "references", foreign_key.confdeltype as "onDelete",
      not attribute.attnotnull as "nullable"
    from pg_constraint foreign_key
    join pg_class source on source.oid = foreign_key.conrelid
    join pg_class target on target.oid = foreign_key.confrelid
    join pg_attribute attribute on attribute.attrelid = foreign_key.conrelid
      and attribute.attnum = any(foreign_key.conkey)
    where foreign_key.contype = 'f'
      and foreign_key.connamespace = 'public'::regnamespace
    order by 1, 2, 3`);
  return {
    tables: tables.rows.map((row) => row.table),
    columns: columns.rows,
    links: links.rows,
  };
}

export interface FindUnmarkedRetentionInput {
  declarations: readonly PersonDataDeclaration[];
  /** The switchable Modules: each of their tables needs a retention mark. */
  switchableModules: readonly string[];
}

/** Every table of a switchable Module with no retention mark (spec #1555). */
export function findUnmarkedRetention({
  declarations,
  switchableModules,
}: FindUnmarkedRetentionInput): string[] {
  return declarations
    .filter(({ module }) => switchableModules.includes(module))
    .flatMap(({ module, tables }) =>
      tables
        .filter(({ retention }) => retention === undefined)
        .map(({ table }) => `${table}: ${module} gives it no retention mark`),
    );
}

export interface FindUnansweredInput {
  catalog: Catalog;
  declarations: readonly PersonDataDeclaration[];
}

/**
 * Test 1's four rules, plus the ways a mark goes wrong: every table is
 * marked by exactly one Module; every link to a Person, every JSON column and
 * every text column of a table with such a link is marked; a link marked
 * anything but delete does not cascade and can be empty; a mark names a table
 * and column that exist. A link is never marked `stays`, except the Operator
 * Action's operator while it refuses deletion (`STAYS_LINK`). One line per
 * problem, so a failure says what to fix.
 */
export function findUnanswered({
  catalog,
  declarations,
}: FindUnansweredInput): string[] {
  const problems: string[] = [];
  const owners = new Map<string, string[]>();
  const marks = new Map<string, PersonDataMark>();
  for (const { module, tables } of declarations) {
    for (const { table, columns } of tables) {
      owners.set(table, [...(owners.get(table) ?? []), module]);
      for (const [mark, names] of Object.entries(columns ?? {})) {
        for (const column of names) {
          const key = `${table}.${column}`;
          if (marks.has(key)) problems.push(`${key}: marked twice`);
          marks.set(key, mark as PersonDataMark);
        }
      }
    }
  }
  const existing = new Set(catalog.tables);
  const existingColumns = new Set(
    catalog.columns.map(({ table, column }) => `${table}.${column}`),
  );

  for (const table of catalog.tables) {
    const modules = owners.get(table) ?? [];
    if (modules.length === 0) problems.push(`${table}: no Module marks it`);
    if (modules.length > 1) {
      problems.push(`${table}: marked by ${modules.join(' and ')}`);
    }
  }
  for (const [table, modules] of owners) {
    if (!existing.has(table)) {
      problems.push(
        `${table}: marked by ${modules.join(' and ')}, no such table`,
      );
    }
  }
  for (const key of marks.keys()) {
    const [table] = key.split('.');
    if (existing.has(table ?? '') && !existingColumns.has(key)) {
      problems.push(`${key}: marked, no such column`);
    }
  }

  const personLinks = catalog.links.filter(({ references }) =>
    PERSON_TABLES.has(references),
  );
  const linkingTables = new Set(personLinks.map(({ table }) => table));
  const linkColumns = new Set(
    personLinks.map(({ table, column }) => `${table}.${column}`),
  );
  for (const { table, column, references, onDelete, nullable } of personLinks) {
    const mark = marks.get(`${table}.${column}`);
    if (!mark) {
      problems.push(`${table}.${column}: links to ${references}, no mark`);
    } else if (mark === 'stays') {
      const isException =
        `${table}.${column}` === STAYS_LINK &&
        onDelete === STAYS_LINK_ON_DELETE;
      if (!isException) {
        problems.push(
          `${table}.${column}: links to ${references}, marked stays`,
        );
      }
    } else if (mark !== 'delete' && onDelete === 'c') {
      problems.push(
        `${table}.${column}: marked ${mark}, cascades from ${references}`,
      );
    } else if (mark !== 'delete' && !nullable) {
      problems.push(`${table}.${column}: marked ${mark}, cannot be empty`);
    }
  }
  for (const { table, column, dataType } of catalog.columns) {
    const key = `${table}.${column}`;
    if (marks.has(key) || linkColumns.has(key)) continue;
    if (JSON_TYPES.has(dataType)) {
      problems.push(`${table}.${column}: JSON, no mark`);
    } else if (TEXT_TYPES.has(dataType) && linkingTables.has(table)) {
      problems.push(
        `${table}.${column}: text beside a link to a Person, no mark`,
      );
    }
  }
  return problems.sort();
}
