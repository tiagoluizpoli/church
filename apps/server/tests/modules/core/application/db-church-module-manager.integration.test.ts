import { appConfig } from '@church/app-config';
import { churchModule } from '@church/db';
import { addMilliseconds, resetClock, setTestClock } from '@lunalabs/time';
import { asc, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { notificationNamedFields } from '@/main/di/notification-kinds';
import { BillingModuleSwitch } from '@/modules/billing/application/billing-module-switch';
import { billingNotificationRequestDataSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import { DrizzleBillingAudienceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-billing-audience.repository';
import { DrizzleMemberCountRepository } from '@/modules/billing/infrastructure/repositories/drizzle-member-count.repository';
import { DrizzleModuleTrialRepository } from '@/modules/billing/infrastructure/repositories/drizzle-module-trial.repository';
import { DrizzlePriceTableRepository } from '@/modules/billing/infrastructure/repositories/drizzle-price-table.repository';
import { DrizzleTermsRepository } from '@/modules/billing/infrastructure/repositories/drizzle-terms.repository';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import { DbChurchModuleManager } from '@/modules/core/application/db-church-module-manager';
import { RunningTimeBlockReader } from '@/modules/core/application/running-time-block-reader';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { IModuleSwitchBilling } from '@/modules/core/domain/contracts/application/module-switch-billing';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleRunningTimeBlockRepository } from '@/modules/core/infrastructure/repositories/drizzle-running-time-block.repository';
import { DrizzleRuntimeConfigurationRepository } from '@/modules/core/infrastructure/repositories/drizzle-runtime-configuration.repository';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import { buildBillIssuer } from '@/tests/test-support/bill-issuer';
import { nullChurchIdentity } from '@/tests/test-support/church-identity-snapshotter';
import {
  after,
  auditsOf,
  buildModuleChurches,
  CHURCH,
  DAY_MS,
  HOUR_MS,
  NOW,
  SEEDED_TRIAL,
} from '@/tests/test-support/church-modules';
import { buildPrice, LAUNCHED_AT } from '@/tests/test-support/price-table';

/** Billing as the composition root builds it. */
const buildBilling = () =>
  new BillingModuleSwitch({
    churchRepository: new DrizzleChurchRepository({ db }),
    memberCountRepository: new DrizzleMemberCountRepository({ db }),
    moduleTrialRepository: new DrizzleModuleTrialRepository({ db }),
    priceTableRepository: new DrizzlePriceTableRepository({ db }),
    termsRepository: new DrizzleTermsRepository({ db }),
    billingAudienceRepository: new DrizzleBillingAudienceRepository({ db }),
    notifications: new ChurchNotifications({
      outboxRepository: new DrizzleOutboxRepository({ db }),
      churchIdentity: nullChurchIdentity,
      schemas: billingNotificationRequestDataSchemas,
      namedFields: notificationNamedFields,
    }),
    billIssuer: buildBillIssuer({ switchableModules: ['scheduling', 'kids'] }),
    config: appConfig,
  });

/** The made-up second paid Module's price for the Churches' Member Range. */
const buildKidsPrice = () =>
  buildPrice({
    module: 'kids',
    memberRange: 1,
    priceReais: 30,
    effectiveFrom: LAUNCHED_AT,
  });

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
function buildManager(
  churchModuleRepository: DrizzleChurchModuleRepository,
  billing: IModuleSwitchBilling = buildBilling(),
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
    billing,
    switchableModules: ['scheduling', 'kids'],
    config: appConfig,
  });
}

function turnKidsOnAndSchedulingOff(
  churchModuleRepository: DrizzleChurchModuleRepository,
  billing?: IModuleSwitchBilling,
) {
  return buildManager(churchModuleRepository, billing).update({
    churchId: ChurchId.from(CHURCH),
    actorId: UserId.from('ada'),
    changes: [
      { module: 'scheduling', isOn: false },
      { module: 'kids', isOn: true },
    ],
    logError: () => {},
  });
}

/** Billing's answers as today, with the one given replaced. */
function billingWith(answer: Partial<IModuleSwitchBilling>) {
  return Object.assign(buildBilling(), answer);
}

/** Whether another transaction can take the Church lock now, waiting at most a moment. */
async function isChurchLockFree(): Promise<boolean> {
  try {
    await new DrizzleUnitOfWork({ db }).run((tx) =>
      new DrizzleChurchAccessRepository({ db }).lockChurch({
        churchId: ChurchId.from(CHURCH),
        maxWaitMs: 200,
        tx,
      }),
    );
    return true;
  } catch {
    return false;
  }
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
    await buildKidsPrice();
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
        memberCount: 4,
        memberRange: { from: 0, upTo: 150 },
        modules: [
          {
            module: 'scheduling',
            isOn: false,
            turningOff: null,
            listPriceReais: 50,
            ...SEEDED_TRIAL,
          },
          {
            module: 'kids',
            isOn: true,
            turningOff: null,
            listPriceReais: 30,
            ...SEEDED_TRIAL,
            // Started by this turn-on, on the seeded Trial's day.
            trial: { ...SEEDED_TRIAL.trial, startedAt: NOW },
          },
        ],
        openCycles: [],
        // The stub allows every permission, the Owner's too.
        terms: {
          version: '1',
          isAccepted: true,
          mayAccept: true,
          announced: null,
        },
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

describe('what Billing answers the Module switch', () => {
  beforeEach(async () => {
    setTestClock({ instant: NOW });
    await truncateAll();
    await buildModuleChurches();
    await buildKidsPrice();
  });

  afterEach(() => {
    resetClock();
  });

  it('"turned on" is told under the Church lock, inside the turn-on', async () => {
    const lockFreeWhenTold: boolean[] = [];
    const billing = billingWith({
      onTurnedOn: async () => {
        lockFreeWhenTold.push(await isChurchLockFree());
      },
    });

    await turnKidsOnAndSchedulingOff(
      new DrizzleChurchModuleRepository({ db }),
      billing,
    );

    expect(lockFreeWhenTold).toEqual([false]);
  });

  it('a "turned on" answer that fails undoes the whole change', async () => {
    const billing = billingWith({
      onTurnedOn: async () => {
        throw new Error('Trial not written');
      },
    });

    await expect(
      turnKidsOnAndSchedulingOff(
        new DrizzleChurchModuleRepository({ db }),
        billing,
      ),
    ).rejects.toThrow('Trial not written');

    expect(await stored()).toEqual([{ module: 'scheduling', isOn: true }]);
    expect(await auditsOf()).toEqual([]);
  });

  it('a "no" refuses every change of the request', async () => {
    // No reason exists yet: #1759 and #1761 add the first ones.
    const reason = 'MODULE_PRICE_MISSING' as never;
    const billing = billingWith({
      mayTurnOn: async () => ({ allowed: false, reason }),
    });

    const outcome = await turnKidsOnAndSchedulingOff(
      new DrizzleChurchModuleRepository({ db }),
      billing,
    );

    expect(outcome).toEqual({ kind: 'refused', module: 'kids', reason });
    expect(await stored()).toEqual([{ module: 'scheduling', isOn: true }]);
    expect(await auditsOf()).toEqual([]);
  });

  it('a turn-off waits for the earliest Billing allows, then applies', async () => {
    const billing = billingWith({
      findEarliestTurnOff: async ({ at }) =>
        addMilliseconds({ instant: at, milliseconds: DAY_MS }),
    });
    const manager = buildManager(
      new DrizzleChurchModuleRepository({ db }),
      billing,
    );
    const churchId = ChurchId.from(CHURCH);
    await manager.update({
      churchId,
      actorId: UserId.from('ada'),
      changes: [{ module: 'scheduling', isOn: false }],
      logError: () => {},
    });
    const waiting = {
      module: 'scheduling',
      isOn: true,
      turningOff: {
        requestedAt: NOW,
        appliesNotBefore: after(DAY_MS),
        latestAt: after(
          DAY_MS + appConfig.moduleTurnOff.defaultMaxWaitHours * HOUR_MS,
        ),
      },
      listPriceReais: 50,
      ...SEEDED_TRIAL,
    };
    const view = async () =>
      (await manager.getModules({ churchId, actorId: UserId.from('ada') }))
        .modules;
    expect((await view())[0]).toEqual(waiting);

    setTestClock({ instant: after(DAY_MS - 1) });
    await manager.applyTurnOffs({ churchId });
    expect((await view())[0]).toEqual(waiting);

    setTestClock({ instant: after(DAY_MS) });
    await manager.applyTurnOffs({ churchId });
    expect((await view())[0]).toEqual({
      module: 'scheduling',
      isOn: false,
      turningOff: null,
      listPriceReais: 50,
      ...SEEDED_TRIAL,
    });
  });
});
