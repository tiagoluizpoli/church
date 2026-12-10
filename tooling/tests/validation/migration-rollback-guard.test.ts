import { describe, expect, it } from 'bun:test';
import {
  getMigrationRollbackFailures,
  readMigrationFiles,
} from '../../validation/migration-rollback-guard';

const NEW_MIGRATION = 'packages/db/src/migrations/0094_add_note.sql';
const ADD_COLUMN = 'ALTER TABLE "note" ADD COLUMN "body" text;';
const MISSING =
  `${NEW_MIGRATION}: declare on its own line "-- rollback-compatible: <why the previous application still works>"` +
  ' or "-- rollback-incompatible: <why>" (docs/agents/backend.md, "Rollback-compatible migrations")';

describe('Migration rollback guard', () => {
  it('rejects a new migration without either marker, naming the file', () => {
    expect(
      getMigrationRollbackFailures({
        migrations: { [NEW_MIGRATION]: ADD_COLUMN },
      }),
    ).toEqual([MISSING]);
  });

  it('accepts a new migration that declares it rollback-compatible', () => {
    expect(
      getMigrationRollbackFailures({
        migrations: {
          [NEW_MIGRATION]: `-- rollback-compatible: adds a nullable column\n${ADD_COLUMN}`,
        },
      }),
    ).toEqual([]);
  });

  it('accepts a new migration that declares it rollback-incompatible', () => {
    expect(
      getMigrationRollbackFailures({
        migrations: {
          [NEW_MIGRATION]:
            '-- rollback-incompatible: drops a column the previous application reads\n' +
            'ALTER TABLE "note" DROP COLUMN "body";',
        },
      }),
    ).toEqual([]);
  });

  it('rejects a marker with an empty reason', () => {
    expect(
      getMigrationRollbackFailures({
        migrations: {
          [NEW_MIGRATION]: `-- rollback-compatible:   \n${ADD_COLUMN}`,
          'packages/db/src/migrations/0095_drop_note.sql':
            '-- rollback-incompatible:\nALTER TABLE "note" DROP COLUMN "body";',
        },
      }),
    ).toEqual([
      `${NEW_MIGRATION}: "-- rollback-compatible:" needs one space and a reason after the colon`,
      'packages/db/src/migrations/0095_drop_note.sql: "-- rollback-incompatible:" needs one space and a reason after the colon',
    ]);
  });

  it('rejects a migration that carries both markers', () => {
    expect(
      getMigrationRollbackFailures({
        migrations: {
          [NEW_MIGRATION]:
            '-- rollback-compatible: adds a nullable column\n' +
            `-- rollback-incompatible: drops a column\n${ADD_COLUMN}`,
        },
      }),
    ).toEqual([
      `${NEW_MIGRATION}: declares both markers; keep exactly one of ${'"-- rollback-compatible: <why the previous application still works>"'} or "-- rollback-incompatible: <why>"`,
    ]);
  });

  it('leaves the applied migrations 0000 to 0093 unchecked', () => {
    expect(
      getMigrationRollbackFailures({
        migrations: {
          'packages/db/src/migrations/0000_init.sql': ADD_COLUMN,
          'packages/db/src/migrations/0093_swap_request_replacement_backfill.sql':
            ADD_COLUMN,
          [NEW_MIGRATION]: ADD_COLUMN,
        },
      }),
    ).toEqual([MISSING]);
  });

  it('passes the repository migrations', () => {
    expect(getMigrationRollbackFailures(readMigrationFiles())).toEqual([]);
  });

  it('reads every SQL migration of the repository', () => {
    const paths = Object.keys(readMigrationFiles().migrations);
    expect(paths).toContain(
      'packages/db/src/migrations/0000_sturdy_red_wolf.sql',
    );
    expect(paths).toContain(
      'packages/db/src/migrations/0093_swap_request_replacement_backfill.sql',
    );
    expect(paths.every((path) => path.endsWith('.sql'))).toBe(true);
  });
});
