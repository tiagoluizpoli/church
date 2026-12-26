import { NotFoundError } from '@lunalabs/building-blocks';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { EventId } from '@/modules/core/domain/branded-ids/event-id';
import { DrizzleEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-event.repository';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';

describe('DrizzleEventRepository (extra coverage)', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('getById throws NotFoundError for a well-formed uuid that does not exist', async () => {
    const seed = await seedSchedulingPhase3Base();
    const repo = new DrizzleEventRepository({ db: schedulingTestDb });

    await expect(
      repo.getById({
        churchId: ChurchId.from(seed.churchAId),
        eventId: EventId.from('99999999-9999-4999-8999-999999999999'),
      }),
    ).rejects.toThrow(NotFoundError);
  });
});
