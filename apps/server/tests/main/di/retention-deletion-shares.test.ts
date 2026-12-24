import { describe, expect, it } from 'vitest';
import { PERSON_DATA_DECLARATIONS } from '@/main/di/person-data';
import { buildRetentionDeletionShares } from '@/main/di/retention-deletion-shares';
import { RETENTION_SHARES } from '@/main/di/retention-shares';
import { SWITCHABLE_MODULES } from '@/main/di/switchable-modules';
import type { PersonDataDeclaration } from '@/modules/core/domain/person-data/person-data-declaration';

// Built only to read their Modules: nothing here is ever called.
const deleting = buildRetentionDeletionShares({
  schedulingRetentionRepository: {} as never,
  outboxRepository: {} as never,
});

interface MissingSharesInput {
  switchableModules: readonly string[];
  declarations: readonly PersonDataDeclaration[];
}

/** Each share a switchable Module that declares tables of its own still lacks. */
function missingShares({
  switchableModules,
  declarations,
}: MissingSharesInput): string[] {
  const lists = { 'the rule': RETENTION_SHARES, 'the deletion': deleting };
  return declarations
    .filter(
      ({ module, tables }) =>
        switchableModules.includes(module) && tables.length > 0,
    )
    .flatMap(({ module }) =>
      Object.entries(lists)
        .filter(
          ([, shares]) => !shares.some((share) => share.module === module),
        )
        .map(([list]) => `${module}: no share for ${list}`),
    );
}

describe('the retention shares (spec #1555)', () => {
  it('every switchable Module that keeps data has both shares', () => {
    expect(
      missingShares({
        switchableModules: SWITCHABLE_MODULES,
        declarations: PERSON_DATA_DECLARATIONS,
      }),
    ).toEqual([]);
  });

  it('finds a new switchable Module with a table and no share', () => {
    expect(
      missingShares({
        switchableModules: [...SWITCHABLE_MODULES, 'made-up'],
        declarations: [
          ...PERSON_DATA_DECLARATIONS,
          {
            module: 'made-up',
            tables: [{ table: 'made_up', mark: 'stays', retention: 'delete' }],
          },
        ],
      }),
    ).toEqual([
      'made-up: no share for the rule',
      'made-up: no share for the deletion',
    ]);
  });

  it('the job deletes exactly the Modules the rule counts for', () => {
    expect(deleting.map(({ module }) => module).toSorted()).toEqual(
      RETENTION_SHARES.map(({ module }) => module).toSorted(),
    );
  });
});
