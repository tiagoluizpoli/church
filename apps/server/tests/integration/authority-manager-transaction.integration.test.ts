import * as schema from '@church/db';
import { getIntegrationDatabaseUrl } from '@church/db/integration-database-url';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { beforeEach, describe, expect, it } from 'vitest';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleSchedulingScopeResolver } from '@/modules/core/infrastructure/auth/drizzle-scheduling-scope-resolver';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  resetSchedulingPhase3Db,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';

/** Runs `work` in a transaction on a one-connection pool: any read outside the transaction times out. */
async function inOneConnectionTransaction<T>(
  work: (manager: DbAuthorityManager, tx: TransactionContext) => Promise<T>,
): Promise<T> {
  const pool = new pg.Pool({
    connectionString: getIntegrationDatabaseUrl(),
    max: 1,
    connectionTimeoutMillis: 2_000,
  });
  const db = drizzle(pool, { schema });
  const manager = new DbAuthorityManager({
    actorRepository: new DrizzleAuthorityActorResolver({ db }),
    scopeRepository: new DrizzleSchedulingScopeResolver({ db }),
    ministryRepository: new DrizzleMinistryRepository({
      db,
      reviewAnswers: [],
    }),
  });
  try {
    return await new DrizzleUnitOfWork({ db }).run((tx) => work(manager, tx));
  } finally {
    await pool.end();
  }
}

describe("DbAuthorityManager inside the caller's transaction", () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('decides authority and invitation authority without a second connection', async () => {
    const { churchAId, adminUserId, ministryAId } =
      await seedSchedulingPhase3Base();
    const churchId = ChurchId.from(churchAId);
    const userId = UserId.from(adminUserId);

    const [decision, invitations] = await inOneConnectionTransaction(
      async (manager, tx) => [
        await manager.decidePermission({
          churchId,
          userId,
          question: {
            permission: 'core:calendar.change',
            record: { churchId },
          },
          scope: 'object',
          tx,
        }),
        await manager.canManageInvitations({
          churchId,
          userId,
          invitations: [
            {
              ministryId: MinistryId.from(ministryAId),
              ministryAccessLevel: 'volunteer',
            },
          ],
          tx,
        }),
      ],
    );

    expect(decision.allowed).toBe(true);
    expect(invitations).toEqual([true]);
  });
});
