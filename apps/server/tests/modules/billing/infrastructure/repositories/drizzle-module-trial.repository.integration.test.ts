import { churchModule } from '@church/db';
import {
  parseCalendarDay,
  resetClock,
  setTestClock,
  toDate,
} from '@lunalabs/time';
import { and, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DrizzleModuleTrialRepository } from '@/modules/billing/infrastructure/repositories/drizzle-module-trial.repository';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  buildModuleChurches,
  CHURCH,
  NOW,
  OTHER_CHURCH,
  SEEDED_TRIAL,
  trialsOf,
} from '@/tests/test-support/church-modules';

const repository = new DrizzleModuleTrialRepository({ db });
const unitOfWork = new DrizzleUnitOfWork({ db });
const trial = { churchId: ChurchId.from(CHURCH), module: 'scheduling' };
const lastDay = parseCalendarDay({ value: SEEDED_TRIAL.trial.lastDay });

const markSeven = () =>
  unitOfWork.run((tx) =>
    repository.markNoticeSent({ ...trial, daysBefore: 7, tx }),
  );

async function turnOff(churchId: string) {
  await db
    .update(churchModule)
    .set({ isOn: false })
    .where(
      and(
        eq(churchModule.churchId, churchId),
        eq(churchModule.module, 'scheduling'),
      ),
    );
}

beforeEach(async () => {
  setTestClock({ instant: NOW });
  await truncateAll();
  await buildModuleChurches();
});

afterEach(() => {
  resetClock();
});

describe('DrizzleModuleTrialRepository, the Trial-ending notices', () => {
  it('records a notice once: one of two calls, side by side, records it', async () => {
    const recorded = await Promise.all([markSeven(), markSeven()]);
    expect(recorded.toSorted()).toEqual([false, true]);
    expect(await markSeven()).toBe(false);

    const [row] = await trialsOf();
    expect(row?.noticeDaysSent).toEqual([7]);
  });

  it('records none while the Module is off', async () => {
    await turnOff(CHURCH);

    expect(await markSeven()).toBe(false);
    const [row] = await trialsOf();
    expect(row?.noticeDaysSent).toEqual([]);
  });

  it('records none while the Module is locked: a Trial listed before the Lock (spec #1552)', async () => {
    await db
      .update(churchModule)
      .set({ lockedSince: toDate({ instant: NOW }) })
      .where(
        and(
          eq(churchModule.churchId, CHURCH),
          eq(churchModule.module, 'scheduling'),
        ),
      );

    expect(await markSeven()).toBe(false);
    const [row] = await trialsOf();
    expect(row?.noticeDaysSent).toEqual([]);
  });

  it('reads only the Trials whose Module is on', async () => {
    await turnOff(OTHER_CHURCH);

    const states = await repository.listNoticeStates({
      lastDayFrom: lastDay,
      lastDayTo: lastDay,
      limit: 10,
    });
    expect(states).toEqual([
      {
        ...trial,
        timeZone: 'America/Sao_Paulo',
        lastDay,
        chargeableFrom: SEEDED_TRIAL.chargeableFrom,
        noticeDaysSent: [],
        courtesyPeriods: [],
      },
    ]);
  });

  it('reads no Trial whose Module is locked: it gets no Trial-ending notice (spec #1552, O3)', async () => {
    await db
      .update(churchModule)
      .set({ lockedSince: toDate({ instant: NOW }) })
      .where(
        and(
          eq(churchModule.churchId, OTHER_CHURCH),
          eq(churchModule.module, 'scheduling'),
        ),
      );

    const states = await repository.listNoticeStates({
      lastDayFrom: lastDay,
      lastDayTo: lastDay,
      limit: 10,
    });
    expect(states).toEqual([
      {
        ...trial,
        timeZone: 'America/Sao_Paulo',
        lastDay,
        chargeableFrom: SEEDED_TRIAL.chargeableFrom,
        noticeDaysSent: [],
        courtesyPeriods: [],
      },
    ]);
  });
});
