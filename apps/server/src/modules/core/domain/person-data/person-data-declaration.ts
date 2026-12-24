/**
 * What happens to a piece of data when its Person deletes their account
 * (spec #1545, section 2; ADR-0027):
 * - `delete`: it goes;
 * - `anonymise`: it stays, without the link to the Person;
 * - `log`: it stays, without the link, and keeps the name for a year;
 * - `stays`: it refers to no Person, or is text nobody can search (W4). A
 *   link to a Person is never `stays`, except the Operator Action's operator:
 *   the Platform Operator's User, which can't be deleted (#1554).
 */
export type PersonDataMark = 'delete' | 'anonymise' | 'log' | 'stays';

/**
 * What happens to a switchable Module's table once the Module has been off
 * for the retention period (spec #1555): `delete` its Church's rows, or `keep`
 * them.
 */
export type RetentionMark = 'delete' | 'keep';

/** Column names as the database has them, by their mark. */
export type PersonDataColumns = Readonly<
  Partial<Record<PersonDataMark, readonly string[]>>
>;

/** One table's answer, by the names the database gives it and its columns. */
export interface TablePersonData {
  readonly table: string;
  /**
   * What happens to its rows: `delete` when a link to the Person deletes them,
   * `anonymise` or `log` when they stay without it, `stays` when no row is
   * about a Person.
   */
  readonly mark: PersonDataMark;
  /**
   * Each link to a Person, each JSON column and each text column of a table
   * with such a link (test 1's rules). A link marked anything but `delete`
   * never cascades.
   */
  readonly columns?: PersonDataColumns;
  /** Required on every table of a switchable Module (test 1, spec #1555). */
  readonly retention?: RetentionMark;
}

/**
 * A Module's declaration, the account-deletion extension point's first part:
 * every table the Module owns, by its name in the database. It names no
 * Person, so it can be read without one (#1555).
 */
export interface PersonDataDeclaration {
  /** The Module's name: its prefix, or the Supporting Module's. */
  readonly module: string;
  readonly tables: readonly TablePersonData[];
}
