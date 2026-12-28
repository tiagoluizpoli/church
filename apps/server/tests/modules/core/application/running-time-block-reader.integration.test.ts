import { churchModule } from '@church/db';
import { beforeEach, describe, expect, it } from 'vitest';
import { RunningTimeBlockReader } from '@/modules/core/application/running-time-block-reader';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { IServedModule } from '@/modules/core/domain/contracts/application/served-module';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { DrizzleRunningTimeBlockRepository } from '@/modules/core/infrastructure/repositories/drizzle-running-time-block.repository';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  after,
  buildBlock,
  buildModuleChurches,
  buildServingMinistry,
  CHURCH,
  MINUTE_MS,
  NOW,
} from '@/tests/test-support/church-modules';

const churchId = ChurchId.from(CHURCH);

interface FakeModuleInput {
  module: string;
  ministryId: string;
  prepMinutes: number;
  wrapUpMinutes: number;
}

/** A Module that gives one Ministry these minutes. */
function fakeModule({
  module,
  ministryId,
  ...minutes
}: FakeModuleInput): IServedModule {
  return {
    module,
    onMinistryCreated: async () => undefined,
    listServingMinistries: async () => [],
    listHeldCycles: async () => [],
    listWorkingMinutes: async () => [
      { ministryId: MinistryId.from(ministryId), ...minutes },
    ],
  };
}

function isRunningAt(minute: number, servedModules: IServedModule[]) {
  const reader = new RunningTimeBlockReader({
    churchModuleRepository: new DrizzleChurchModuleRepository({ db }),
    runningTimeBlockRepository: new DrizzleRunningTimeBlockRepository({ db }),
    servedModules,
  });
  const at = after(minute * MINUTE_MS);
  return new DrizzleUnitOfWork({ db }).run((tx) =>
    reader.isAnyRunning({ churchId, at, tx }),
  );
}

describe('the running time block check', () => {
  let ministryId: string;

  // A block from the 60th to the 120th minute, served by one Ministry.
  beforeEach(async () => {
    await truncateAll();
    await buildModuleChurches();
    const { id: blockId } = await buildBlock({
      start: 60 * MINUTE_MS,
      end: 120 * MINUTE_MS,
    });
    ministryId = await buildServingMinistry({
      name: 'Louvor',
      blockId,
      prepMinutes: 0,
      wrapUpMinutes: 0,
    });
  });

  const turnOn = (module: string, isOn: boolean) =>
    db.insert(churchModule).values({
      churchId: CHURCH,
      module,
      isOn,
      changedAt: new Date(NOW),
    });

  it('takes one Ministry’s widest minutes across the Modules that are on', async () => {
    await turnOn('kids', true);
    const modules = [
      fakeModule({
        module: 'scheduling',
        ministryId,
        prepMinutes: 10,
        wrapUpMinutes: 40,
      }),
      fakeModule({
        module: 'kids',
        ministryId,
        prepMinutes: 30,
        wrapUpMinutes: 5,
      }),
    ];

    const answers = [];
    for (const minute of [29, 30, 159, 160]) {
      answers.push(await isRunningAt(minute, modules));
    }

    expect(answers).toEqual([false, true, true, false]);
  });

  it.each([
    'off',
    'without a record',
  ])('never asks a Module that is %s', async (how) => {
    if (how === 'off') await turnOn('kids', false);
    const kids = fakeModule({
      module: 'kids',
      ministryId,
      prepMinutes: 30,
      wrapUpMinutes: 30,
    });

    expect(await isRunningAt(45, [kids])).toBe(false);
    expect(await isRunningAt(130, [kids])).toBe(false);
    expect(await isRunningAt(60, [kids])).toBe(true);
  });
});
