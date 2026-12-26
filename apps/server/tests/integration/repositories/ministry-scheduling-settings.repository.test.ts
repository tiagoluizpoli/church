import { ministrySchedulingSettings } from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { DrizzleEventGroupRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-event-group.repository';
import { DrizzleMinistrySchedulingSettingsRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-scheduling-settings.repository';
import { buildMinistry } from '@/seeds/builders/ministry';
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
    foreignMinistryId: MinistryId.from(base.ministryBId),
  };
}

/** The app left the Ministry without its settings row. */
async function dropRow(ministryId: MinistryId) {
  await schedulingTestDb
    .delete(ministrySchedulingSettings)
    .where(eq(ministrySchedulingSettings.ministryId, ministryId));
}

const UNKNOWN_MINISTRY_ID = MinistryId.from(
  '33333333-3333-4333-8333-33333333333f',
);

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

  it('reads a Ministry without its settings row as serving with no Prep or Wrap-up, and writes the row on save', async () => {
    const { churchId, ministryId } = await seed();
    await dropRow(ministryId);

    expect(await settings.getPart({ churchId, ministryId })).toEqual({
      stopRequestedAt: null,
      prepMinutes: 0,
      wrapUpMinutes: 0,
    });
    const saved = await settings.savePart({
      churchId,
      ministryId,
      wrapUpMinutes: 20,
    });

    expect(saved).toEqual({
      stopRequestedAt: null,
      prepMinutes: 0,
      wrapUpMinutes: 20,
    });
    expect(await storedRows(ministryId)).toMatchObject([
      { ministryId, churchId, stopRequestedAt: null, wrapUpMinutes: 20 },
    ]);
  });

  it("reads and saves nothing for another Church's Ministry, with or without its row, or an unknown id", async () => {
    const { churchId, otherChurchId, foreignMinistryId } = await seed();
    const built = await buildMinistry({
      db: schedulingTestDb,
      churchId: otherChurchId,
      name: 'Foreign without a row',
    });
    const rowless = MinistryId.from(built.id);
    await dropRow(rowless);

    for (const ministryId of [
      foreignMinistryId,
      rowless,
      UNKNOWN_MINISTRY_ID,
    ]) {
      expect(await settings.getPart({ churchId, ministryId })).toBeUndefined();
      expect(
        await settings.savePart({
          churchId,
          ministryId,
          serving: false,
          prepMinutes: 15,
        }),
      ).toBeUndefined();
    }
    expect(await storedRows(foreignMinistryId)).toMatchObject([
      { stopRequestedAt: null, prepMinutes: 0 },
    ]);
    expect(await storedRows(rowless)).toEqual([]);
    expect(await storedRows(UNKNOWN_MINISTRY_ID)).toEqual([]);
  });
});
