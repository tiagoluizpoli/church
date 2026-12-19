import { appConfig } from '@church/app-config';
import { churchModule } from '@church/db';
import { resetClock, setTestClock } from '@lunalabs/time';
import { asc, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DbChurchModuleManager } from '@/modules/core/application/db-church-module-manager';
import { RunningTimeBlockReader } from '@/modules/core/application/running-time-block-reader';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleRunningTimeBlockRepository } from '@/modules/core/infrastructure/repositories/drizzle-running-time-block.repository';
import { DrizzleRuntimeConfigurationRepository } from '@/modules/core/infrastructure/repositories/drizzle-runtime-configuration.repository';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  auditsOf,
  buildModuleChurches,
  CHURCH,
  NOW,
} from '@/tests/test-support/church-modules';

/** Writes the Module on, then fails: the change before it must not stay. */
class FailingOnRepository extends DrizzleChurchModuleRepository {
  override async saveOn(
    ...args: Parameters<DrizzleChurchModuleRepository['saveOn']>
  ) {
    await super.saveOn(...args);
    throw new Error('On not written');
  }
}

/** The manager as the composition root builds it, for an app with two paid Modules. */
function turnKidsOnAndSchedulingOff(
  churchModuleRepository: DrizzleChurchModuleRepository,
) {
  return new DbChurchModuleManager({
    authorityManager: {
      decidePermission: async () => ({ allowed: true }),
    } as never,
    churchAccessRepository: new DrizzleChurchAccessRepository({ db }),
    churchModuleRepository,
    churchRepository: new DrizzleChurchRepository({ db }),
    cycleRepository: new DrizzleCycleRepository({ db }),
    platformSettingsRepository: new DrizzleRuntimeConfigurationRepository({
      db,
    }),
    runningTimeBlockReader: new RunningTimeBlockReader({
      churchModuleRepository,
      runningTimeBlockRepository: new DrizzleRunningTimeBlockRepository({ db }),
      servedModules: [],
    }),
    unitOfWork: new DrizzleUnitOfWork({ db }),
    switchableModules: ['scheduling', 'kids'],
    config: appConfig,
  }).update({
    churchId: ChurchId.from(CHURCH),
    actorId: UserId.from('ada'),
    changes: [
      { module: 'scheduling', isOn: false },
      { module: 'kids', isOn: true },
    ],
    logError: () => {},
  });
}

const stored = () =>
  db
    .select({ module: churchModule.module, isOn: churchModule.isOn })
    .from(churchModule)
    .where(eq(churchModule.churchId, CHURCH))
    .orderBy(asc(churchModule.module));

describe('two changes in one request', () => {
  beforeEach(async () => {
    setTestClock({ instant: NOW });
    await truncateAll();
    await buildModuleChurches();
  });

  afterEach(() => {
    resetClock();
  });

  it('apply together, tied in the audit', async () => {
    const outcome = await turnKidsOnAndSchedulingOff(
      new DrizzleChurchModuleRepository({ db }),
    );

    expect(outcome).toEqual({
      kind: 'applied',
      view: {
        modules: [
          { module: 'scheduling', isOn: false, turningOff: null },
          { module: 'kids', isOn: true, turningOff: null },
        ],
        openCycles: [],
      },
    });
    expect(await stored()).toEqual([
      { module: 'kids', isOn: true },
      { module: 'scheduling', isOn: false },
    ]);
    const audits = await auditsOf();
    expect(audits.map(({ action, details }) => [action, details])).toEqual([
      ['module_turned_off', { module: 'scheduling' }],
      ['module_turned_on', { module: 'kids' }],
    ]);
    const [first, second] = audits;
    expect(first?.correlationId).toBe(second?.correlationId);
  });

  it('or not at all: the second one fails and the first is undone', async () => {
    await expect(
      turnKidsOnAndSchedulingOff(new FailingOnRepository({ db })),
    ).rejects.toThrow('On not written');

    expect(await stored()).toEqual([{ module: 'scheduling', isOn: true }]);
    expect(await auditsOf()).toEqual([]);
  });
});
