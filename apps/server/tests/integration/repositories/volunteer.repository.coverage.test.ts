import { ministry } from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { DrizzleVolunteerRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer.repository';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';

describe('DrizzleVolunteerRepository (extra coverage)', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('getById throws NotFoundError for a well-formed uuid that does not exist', async () => {
    const seed = await seedSchedulingPhase3Base();
    const repo = new DrizzleVolunteerRepository({ db: schedulingTestDb });

    await expect(
      repo.getById({
        churchId: ChurchId.from(seed.churchAId),
        id: VolunteerId.from('99999999-9999-4999-8999-999999999999'),
      }),
    ).rejects.toThrow(NotFoundError);
  });

  it('listByIds returns [] without querying when ids is empty', async () => {
    const seed = await seedSchedulingPhase3Base();
    const repo = new DrizzleVolunteerRepository({ db: schedulingTestDb });

    const result = await repo.listByIds({
      churchId: ChurchId.from(seed.churchAId),
      ids: [],
    });
    expect(result).toEqual([]);
  });

  it('keeps telling about the leader of an archived Ministry, who leads nothing meanwhile', async () => {
    const seed = await seedSchedulingPhase3Base();
    const repo = new DrizzleVolunteerRepository({ db: schedulingTestDb });
    const churchId = ChurchId.from(seed.churchAId);
    const ministryId = MinistryId.from(seed.ministryAId);
    await schedulingTestDb
      .update(ministry)
      .set({ deletedAt: new Date() })
      .where(eq(ministry.id, ministryId));

    // Who an alert goes to, and who a past Schedule names.
    expect(
      await repo.listActiveLeaderUserIds({ churchId, ministryId }),
    ).toEqual([seed.adminUserId]);
    expect(
      await repo.listMinistryMemberships({ churchId, ministryId }),
    ).toEqual([
      {
        volunteerId: seed.adminVolunteerId,
        qualifiedRoleIds: [],
        ministryAccessLevel: 'leader',
      },
    ]);
    expect(await repo.listActiveMinistryLeaderships({ churchId })).toEqual([]);
  });
});
