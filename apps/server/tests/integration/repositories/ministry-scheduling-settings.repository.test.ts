import { ministrySchedulingSettings } from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { DrizzleEventGroupRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-event-group.repository';
import { DrizzleMinistrySchedulingSettingsRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-scheduling-settings.repository';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';

const settings = new DrizzleMinistrySchedulingSettingsRepository({
  db: schedulingTestDb,
});
const eventGroups = new DrizzleEventGroupRepository({
  db: schedulingTestDb,
  ministrySchedulingSettingsRepository: settings,
});
const unitOfWork = new DrizzleUnitOfWork({ db: schedulingTestDb });

async function seed() {
  const base = await seedSchedulingPhase3Base();
  return {
    churchId: ChurchId.from(base.churchAId),
    otherChurchId: ChurchId.from(base.churchBId),
    ministryId: MinistryId.from(base.ministryAId),
  };
}

function storedRows(ministryId: MinistryId) {
  // list-order: looked up by its primary key
  return schedulingTestDb
    .select()
    .from(ministrySchedulingSettings)
    .where(eq(ministrySchedulingSettings.ministryId, ministryId));
}

describe('DrizzleMinistrySchedulingSettingsRepository', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('reads a new Ministry as all_out with the default catch-all name', async () => {
    const { churchId, ministryId } = await seed();

    expect(await settings.listDirections({ churchId })).toEqual(new Map());
    const setup = await eventGroups.findSetup({ churchId, ministryId });
    expect(setup.catchAllName).toBeNull();
  });

  it('setDefaultDirection persists the new direction and throws NotFoundError for a foreign-church ministry', async () => {
    const { churchId, otherChurchId, ministryId } = await seed();

    const updated = await settings.setDefaultDirection({
      churchId,
      ministryId,
      defaultDirection: 'all_in',
    });
    expect(updated.id).toBe(ministryId);
    expect(await settings.listDirections({ churchId })).toEqual(
      new Map([[ministryId, 'all_in']]),
    );

    await expect(
      settings.setDefaultDirection({
        churchId: otherChurchId,
        ministryId,
        defaultDirection: 'all_out',
      }),
    ).rejects.toThrow(NotFoundError);
    expect(await settings.listDirections({ churchId })).toEqual(
      new Map([[ministryId, 'all_in']]),
    );
  });

  it('keeps the catch-all name and the direction side by side, and the one row once both are back to their defaults', async () => {
    const { churchId, ministryId } = await seed();
    const saveCatchAll = (catchAllName: string | null) =>
      unitOfWork.run((tx) =>
        eventGroups.replaceSetup({
          churchId,
          ministryId,
          groups: [],
          catchAllName,
          tx,
        }),
      );

    await saveCatchAll('Especiais');
    await settings.setDefaultDirection({
      churchId,
      ministryId,
      defaultDirection: 'all_in',
    });
    expect(
      (await eventGroups.findSetup({ churchId, ministryId })).catchAllName,
    ).toBe('Especiais');
    expect(await settings.listDirections({ churchId })).toEqual(
      new Map([[ministryId, 'all_in']]),
    );

    await settings.setDefaultDirection({
      churchId,
      ministryId,
      defaultDirection: 'all_out',
    });
    expect(
      (await eventGroups.findSetup({ churchId, ministryId })).catchAllName,
    ).toBe('Especiais');
    await saveCatchAll(null);

    expect(await storedRows(ministryId)).toEqual([
      {
        ministryId,
        churchId,
        defaultDirection: 'all_out',
        eventGroupCatchAllName: null,
        stopRequestedAt: null,
        prepMinutes: 0,
        wrapUpMinutes: 0,
      },
    ]);
  });
});
