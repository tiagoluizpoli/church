import { church, churchModule } from '@church/db';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { testDb } from '@/tests/integration/repositories/setup';

/**
 * The Churches whose Volunteer Scheduling is not on, straight from the stored
 * rows: no row reads as off (spec #1549).
 */
export async function churchesWithoutSchedulingOn(): Promise<string[]> {
  const rows = await testDb
    .select({ churchId: church.id })
    .from(church)
    .leftJoin(
      churchModule,
      and(
        eq(churchModule.churchId, church.id),
        eq(churchModule.module, 'scheduling'),
        eq(churchModule.isOn, true),
      ),
    )
    .where(isNull(churchModule.churchId))
    .orderBy(asc(church.id));
  return rows.map(({ churchId }) => churchId);
}
