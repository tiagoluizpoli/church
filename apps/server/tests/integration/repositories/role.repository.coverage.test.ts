import { NotFoundError } from '@lunalabs/building-blocks';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import { DrizzleRoleRepository } from '@/modules/core/infrastructure/repositories/drizzle-role.repository';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';

describe('DrizzleRoleRepository (extra coverage)', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('getById throws NotFoundError for an invalid uuid', async () => {
    const seed = await seedSchedulingPhase3Base();
    const repo = new DrizzleRoleRepository({ db: schedulingTestDb });
    await expect(
      repo.getById({
        churchId: ChurchId.from(seed.churchAId),
        id: RoleId.from('nope'),
      }),
    ).rejects.toThrow(NotFoundError);
  });
});
