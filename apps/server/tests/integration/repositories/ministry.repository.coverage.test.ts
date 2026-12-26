import { ministry } from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';

describe('DrizzleMinistryRepository (extra coverage)', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('getById throws NotFoundError for an invalid uuid', async () => {
    const seed = await seedSchedulingPhase3Base();
    const repo = new DrizzleMinistryRepository({
      db: schedulingTestDb,
      reviewAnswers: [],
    });
    await expect(
      repo.getById({
        churchId: ChurchId.from(seed.churchAId),
        id: MinistryId.from('nope'),
      }),
    ).rejects.toThrow(NotFoundError);
  });

  it('listByChurch excludes soft-deleted ministries', async () => {
    const seed = await seedSchedulingPhase3Base();
    const repo = new DrizzleMinistryRepository({
      db: schedulingTestDb,
      reviewAnswers: [],
    });
    const churchId = ChurchId.from(seed.churchAId);

    const before = await repo.listByChurch({ churchId });
    expect(before).toHaveLength(1);

    await schedulingTestDb
      .update(ministry)
      .set({ deletedAt: new Date() })
      .where(eq(ministry.id, seed.ministryAId));

    const after = await repo.listByChurch({ churchId });
    expect(after).toHaveLength(0);
  });
});
