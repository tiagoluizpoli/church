import { accessGrant } from '@church/db';
import { inArray, sql } from 'drizzle-orm';
import { testDb } from '@/tests/integration/repositories/setup';

/**
 * The Churches where somebody is Owner or Admin and the Owners aren't exactly
 * one, straight from the stored grants. A Church nobody joined yet has neither.
 */
export async function churchesWithoutOneOwner(): Promise<string[]> {
  const rows = await testDb
    .select({ churchId: accessGrant.churchId })
    .from(accessGrant)
    .where(inArray(accessGrant.role, ['owner', 'admin']))
    .groupBy(accessGrant.churchId)
    .having(sql`count(*) filter (where ${accessGrant.role} = 'owner') <> 1`)
    .orderBy(accessGrant.churchId);
  return rows.map(({ churchId }) => churchId);
}
