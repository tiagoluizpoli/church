import { appConfig } from '@church/app-config';
import { churchModule } from '@church/db';
import {
  addMilliseconds,
  type Instant,
  millisecondsBetween,
  parseInstant,
  resetClock,
  setTestClock,
  toDate,
} from '@lunalabs/time';
import { asc, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { notificationNamedFields } from '@/main/di/notification-kinds';
import { RETENTION_SHARES } from '@/main/di/retention-shares';
import { BillingModuleSwitch } from '@/modules/billing/application/billing-module-switch';
import { billingNotificationRequestDataSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import { DrizzleBillingAudienceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-billing-audience.repository';
import { DrizzleCourtesyRepository } from '@/modules/billing/infrastructure/repositories/drizzle-courtesy.repository';
import { DrizzleModuleTrialRepository } from '@/modules/billing/infrastructure/repositories/drizzle-module-trial.repository';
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
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import { buildBillIssuer } from '@/tests/test-support/bill-issuer';
import { buildBillingStanding } from '@/tests/test-support/billing-standing';
import { nullChurchIdentity } from '@/tests/test-support/church-identity-snapshotter';
import {
  after,
  auditsOf,
  buildBlock,
  buildModuleChurches,
  buildServingMinistry,
  CHURCH,
  DAY_MS,
  dataRetentionTo,
  HOUR_MS,
  MINUTE_MS,
  NO_DATA_RETENTION,
  NOW,
  SEEDED_TRIAL,
  stateOf,
} from '@/tests/test-support/church-modules';
import { buildListPriceReader } from '@/tests/test-support/list-price-reader';
import {
  buildPrice,
  LAUNCH_PRICES,
  LAUNCHED_AT,
  rangePricesOf,
} from '@/tests/test-support/price-table';
import { buildDrizzleServedModules } from '@/tests/test-support/served-modules';

/** Billing as the composition root builds it. */
const buildBilling = () =>
  new BillingModuleSwitch({
    // Every caller may see the bills.
    authorityManager: {
      decidePermission: async () => ({ allowed: true }),
    } as never,
    churchRepository: new DrizzleChurchRepository({ db }),
    listPriceReader: buildListPriceReader(),
    moduleTrialRepository: new DrizzleModuleTrialRepository({ db }),
    courtesyRepository: new DrizzleCourtesyRepository({ db }),
    termsRepository: new DrizzleTermsRepository({ db }),
    billingAudienceRepository: new DrizzleBillingAudienceRepository({ db }),
    notifications: new ChurchNotifications({
      outboxRepository: new DrizzleOutboxRepository({ db }),
      churchIdentity: nullChurchIdentity,
      schemas: billingNotificationRequestDataSchemas,
      namedFields: notificationNamedFields,
    }),
    billIssuer: buildBillIssuer({ switchableModules: ['scheduling', 'kids'] }),
    billingStanding: buildBillingStanding(),
    churchModuleRepository: new DrizzleChurchModuleRepository({ db }),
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
      // As the composition root injects them: Scheduling's Prep and Wrap-up.
      servedModules: buildDrizzleServedModules({ db }),
    }),
    unitOfWork: new DrizzleUnitOfWork({ db }),
    billing,
    switchableModules: ['scheduling', 'kids'],
    retentionShares: RETENTION_SHARES,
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
            locked: false,
            lockWaiting: false,
            listPriceReais: 50,
            rangePrices: rangePricesOf(LAUNCH_PRICES),
            ...SEEDED_TRIAL,
            ...dataRetentionTo('2027-11-02'),
            free: null,
          },
          {
            module: 'kids',
            isOn: true,
            turningOff: null,
            locked: false,
            lockWaiting: false,
            listPriceReais: 30,
            rangePrices: rangePricesOf([30]),
            ...SEEDED_TRIAL,
            // Kids has no retention share: nothing of it is counted.
            dataRetention: null,
            free: null,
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
        turnOnBlocked: false,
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
        kind: 'requested',
        requestedAt: NOW,
        appliesNotBefore: after(DAY_MS),
        latestAt: after(
          DAY_MS + appConfig.moduleTurnOff.defaultMaxWaitHours * HOUR_MS,
        ),
      },
      locked: false,
      lockWaiting: false,
      listPriceReais: 50,
      rangePrices: rangePricesOf(LAUNCH_PRICES),
      ...SEEDED_TRIAL,
      ...NO_DATA_RETENTION,
      free: null,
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
      locked: false,
      lockWaiting: false,
      listPriceReais: 50,
      rangePrices: rangePricesOf(LAUNCH_PRICES),
      ...SEEDED_TRIAL,
      ...dataRetentionTo('2027-11-02'),
      free: null,
    });
  });
});

const churchId = ChurchId.from(CHURCH);
const CAP_MS = appConfig.moduleTurnOff.defaultMaxWaitHours * HOUR_MS;

/** What Billing was told, in order, with the run's instant. */
function recordingBilling() {
  const told: Array<[string, string, Instant, string?]> = [];
  const billing = billingWith({
    onTurnOffApplied: async ({ module, at, kind }) => {
      told.push(['turned off', module, at, kind]);
    },
    onLockApplied: async ({ module, at }) => {
      told.push(['locked', module, at]);
    },
  });
  return { billing, told };
}

/** One of Billing's commands, in a transaction of Billing's own. */
const asBilling = <T>(run: (tx: TransactionContext) => Promise<T>) =>
  new DrizzleUnitOfWork({ db }).run(run);

/** The job's look at the Church, at this instant. */
async function applyAt(
  manager: DbChurchModuleManager,
  instant: Instant,
): Promise<void> {
  setTestClock({ instant });
  await manager.applyTurnOffs({ churchId });
}

describe('the Lock: Billing asks, the job applies (spec #1552)', () => {
  beforeEach(async () => {
    setTestClock({ instant: NOW });
    await truncateAll();
    await buildModuleChurches();
    await buildKidsPrice();
  });

  afterEach(() => {
    resetClock();
  });

  it('asking writes only the waiting Lock, with its latest time set once', async () => {
    const manager = buildManager(new DrizzleChurchModuleRepository({ db }));
    await asBilling((tx) => manager.requestLock({ churchId, at: NOW, tx }));

    expect(await stateOf()).toMatchObject({
      isOn: true,
      lockedSince: null,
      lockRequestedAt: toDate({ instant: NOW }),
      lockLatestAt: toDate({ instant: after(CAP_MS) }),
    });

    // Asking twice moves nothing.
    setTestClock({ instant: after(HOUR_MS) });
    await asBilling((tx) =>
      manager.requestLock({ churchId, at: after(HOUR_MS), tx }),
    );
    expect(await stateOf()).toMatchObject({
      lockRequestedAt: toDate({ instant: NOW }),
      lockLatestAt: toDate({ instant: after(CAP_MS) }),
    });
    // Billing's writes have no actor and are not audited.
    expect(await auditsOf()).toEqual([]);
  });

  it('applies at the next run with no block running, telling Billing once', async () => {
    const { billing, told } = recordingBilling();
    const manager = buildManager(
      new DrizzleChurchModuleRepository({ db }),
      billing,
    );
    await asBilling((tx) => manager.requestLock({ churchId, at: NOW, tx }));

    await applyAt(manager, after(MINUTE_MS));
    await applyAt(manager, after(2 * MINUTE_MS));

    expect(await stateOf()).toMatchObject({
      isOn: true,
      lockedSince: toDate({ instant: after(MINUTE_MS) }),
      lockRequestedAt: null,
      lockLatestAt: null,
    });
    expect(told).toEqual([['locked', 'scheduling', after(MINUTE_MS)]]);
    const view = await manager.getModules({
      churchId,
      actorId: UserId.from('ada'),
    });
    expect(view.modules[0]).toMatchObject({
      isOn: true,
      locked: true,
      lockWaiting: false,
    });
  });

  it('waits while a block runs, and applies at its latest time with one still running', async () => {
    await buildBlock({ start: -HOUR_MS, end: CAP_MS + HOUR_MS });
    const { billing, told } = recordingBilling();
    const manager = buildManager(
      new DrizzleChurchModuleRepository({ db }),
      billing,
    );
    await asBilling((tx) => manager.requestLock({ churchId, at: NOW, tx }));

    await applyAt(manager, after(HOUR_MS));
    await applyAt(manager, after(CAP_MS - MINUTE_MS));
    expect(await stateOf()).toMatchObject({
      lockedSince: null,
      // The job never moves it.
      lockLatestAt: toDate({ instant: after(CAP_MS) }),
    });
    expect(
      (await manager.getModules({ churchId, actorId: UserId.from('ada') }))
        .modules[0],
    ).toMatchObject({ locked: false, lockWaiting: true });

    await applyAt(manager, after(CAP_MS));
    expect(await stateOf()).toMatchObject({
      lockedSince: toDate({ instant: after(CAP_MS) }),
    });
    expect(told).toEqual([['locked', 'scheduling', after(CAP_MS)]]);
  });

  it('waits for the block to end when it ends first', async () => {
    await buildBlock({ start: -HOUR_MS, end: 2 * HOUR_MS });
    const manager = buildManager(new DrizzleChurchModuleRepository({ db }));
    await asBilling((tx) => manager.requestLock({ churchId, at: NOW, tx }));

    await applyAt(manager, after(2 * HOUR_MS - MINUTE_MS));
    expect((await stateOf())?.lockedSince).toBeNull();
    await applyAt(manager, after(2 * HOUR_MS));
    expect((await stateOf())?.lockedSince).toEqual(
      toDate({ instant: after(2 * HOUR_MS) }),
    );
  });

  it('never locks a Module that is off, nor asks for it', async () => {
    const manager = buildManager(new DrizzleChurchModuleRepository({ db }));
    await manager.update({
      churchId,
      actorId: UserId.from('ada'),
      changes: [{ module: 'scheduling', isOn: false }],
      logError: () => {},
    });
    await asBilling((tx) => manager.requestLock({ churchId, at: NOW, tx }));

    expect(await stateOf()).toMatchObject({
      isOn: false,
      lockedSince: null,
      lockRequestedAt: null,
    });
  });

  it('the database refuses a row locked while off', async () => {
    await expect(
      db
        .update(churchModule)
        .set({ isOn: false, lockedSince: toDate({ instant: NOW }) })
        .where(eq(churchModule.churchId, CHURCH)),
    ).rejects.toMatchObject({
      cause: { constraint: 'church_module_lock_check' },
    });
  });
});

describe('the automatic turn-off (spec #1552)', () => {
  beforeEach(async () => {
    setTestClock({ instant: NOW });
    await truncateAll();
    await buildModuleChurches();
    await buildKidsPrice();
  });

  afterEach(() => {
    resetClock();
  });

  it('waits from now with its latest time, clears the Lock when it applies, and tells its kind', async () => {
    await buildBlock({ start: -HOUR_MS, end: 2 * HOUR_MS });
    const { billing, told } = recordingBilling();
    const manager = buildManager(
      new DrizzleChurchModuleRepository({ db }),
      billing,
    );
    await asBilling((tx) => manager.requestLock({ churchId, at: NOW, tx }));
    await applyAt(manager, after(CAP_MS));
    await asBilling((tx) =>
      manager.turnOffAutomatically({
        churchId,
        modules: ['scheduling'],
        at: after(CAP_MS),
        tx,
      }),
    );
    expect(await stateOf()).toMatchObject({
      isOn: true,
      offKind: 'automatic',
      offRequestedAt: toDate({ instant: after(CAP_MS) }),
      offAppliesNotBefore: toDate({ instant: after(CAP_MS) }),
      offLatestAt: toDate({ instant: after(2 * CAP_MS) }),
      offRequestedById: null,
    });

    await applyAt(manager, after(CAP_MS + MINUTE_MS));

    expect(await stateOf()).toMatchObject({
      isOn: false,
      offKind: 'requested',
      offRequestedAt: null,
      lockedSince: null,
      lockRequestedAt: null,
      lockLatestAt: null,
    });
    expect(told).toEqual([
      ['locked', 'scheduling', after(CAP_MS)],
      ['turned off', 'scheduling', after(CAP_MS + MINUTE_MS), 'automatic'],
    ]);
  });

  it('a Lock waiting over the 1st: the Bill issued first asks the automatic turn-off, which alone applies', async () => {
    let manager: DbChurchModuleManager;
    const real = buildBilling();
    // Not while the Lock is asked for: its own clearance comes here too.
    let asked = true;
    const told: Array<[string, string, Instant, string?]> = [];
    const billing = billingWith({
      // The run's clearance issues the 1st's Bill, found overdue: Billing asks
      // the automatic turn-off inside it, once (its own clearance comes back).
      beforeModulesChange: async (input) => {
        if (!asked) {
          asked = true;
          await manager.turnOffAutomatically({
            churchId,
            modules: ['scheduling'],
            at: input.at,
            tx: input.tx,
          });
        }
        return real.beforeModulesChange(input);
      },
      onTurnOffApplied: async ({ module, at, kind }) => {
        told.push(['turned off', module, at, kind]);
      },
      onLockApplied: async ({ module, at }) => {
        told.push(['locked', module, at]);
      },
    });
    manager = buildManager(new DrizzleChurchModuleRepository({ db }), billing);
    await buildBlock({ start: -HOUR_MS, end: 30 * MINUTE_MS });
    await asBilling((tx) => manager.requestLock({ churchId, at: NOW, tx }));
    asked = false;

    // The block has ended: nothing holds the Lock any more.
    await applyAt(manager, after(HOUR_MS));
    await applyAt(manager, after(HOUR_MS + MINUTE_MS));

    expect(told).toEqual([
      ['turned off', 'scheduling', after(HOUR_MS), 'automatic'],
    ]);
    expect(await stateOf()).toMatchObject({
      isOn: false,
      lockedSince: null,
      lockRequestedAt: null,
      offRequestedAt: null,
    });
  });

  it('keeps a requested turn-off that already waits, and its kind', async () => {
    const manager = buildManager(
      new DrizzleChurchModuleRepository({ db }),
      billingWith({
        findEarliestTurnOff: async ({ at }) =>
          addMilliseconds({ instant: at, milliseconds: DAY_MS }),
      }),
    );
    await manager.update({
      churchId,
      actorId: UserId.from('ada'),
      changes: [{ module: 'scheduling', isOn: false }],
      logError: () => {},
    });
    await asBilling((tx) =>
      manager.turnOffAutomatically({
        churchId,
        modules: ['scheduling'],
        at: NOW,
        tx,
      }),
    );

    expect(await stateOf()).toMatchObject({
      offKind: 'requested',
      offRequestedById: 'ada',
      offAppliesNotBefore: toDate({ instant: after(DAY_MS) }),
      // Not due when asked: the first due run sets it.
      offLatestAt: null,
    });
  });

  it('a waiting Lock never applies over a waiting automatic turn-off', async () => {
    await buildBlock({ start: -HOUR_MS, end: 3 * CAP_MS });
    const { billing, told } = recordingBilling();
    const manager = buildManager(
      new DrizzleChurchModuleRepository({ db }),
      billing,
    );
    await asBilling(async (tx) => {
      await manager.requestLock({ churchId, at: NOW, tx });
      await manager.turnOffAutomatically({
        churchId,
        modules: ['scheduling'],
        at: NOW,
        tx,
      });
    });

    // Both are due together: the turn-off applies, and clears the Lock.
    await applyAt(manager, after(CAP_MS));
    expect(await stateOf()).toMatchObject({
      isOn: false,
      lockedSince: null,
      lockRequestedAt: null,
    });
    expect(told).toEqual([
      ['turned off', 'scheduling', after(CAP_MS), 'automatic'],
    ]);
  });
});

describe('a requested turn-off gets its latest time from the first due run (spec #1552)', () => {
  beforeEach(async () => {
    setTestClock({ instant: NOW });
    await truncateAll();
    await buildModuleChurches();
    await buildKidsPrice();
  });

  afterEach(() => {
    resetClock();
  });

  it('set once, by the first run that finds it due, never moved', async () => {
    await buildBlock({ start: -HOUR_MS, end: 10 * DAY_MS });
    const manager = buildManager(
      new DrizzleChurchModuleRepository({ db }),
      billingWith({
        findEarliestTurnOff: async ({ at }) =>
          addMilliseconds({ instant: at, milliseconds: DAY_MS }),
      }),
    );
    await manager.update({
      churchId,
      actorId: UserId.from('ada'),
      changes: [{ module: 'scheduling', isOn: false }],
      logError: () => {},
    });
    expect((await stateOf())?.offLatestAt).toBeNull();

    await applyAt(manager, after(DAY_MS - MINUTE_MS));
    expect((await stateOf())?.offLatestAt).toBeNull();

    // Late: the server was down on the day.
    const firstDue = after(3 * DAY_MS);
    await applyAt(manager, firstDue);
    const latest = addMilliseconds({ instant: firstDue, milliseconds: CAP_MS });
    expect((await stateOf())?.offLatestAt).toEqual(toDate({ instant: latest }));

    await applyAt(manager, after(3 * DAY_MS + HOUR_MS));
    expect((await stateOf())?.offLatestAt).toEqual(toDate({ instant: latest }));

    await applyAt(manager, latest);
    expect((await stateOf())?.isOn).toBe(false);
  });
});

describe('unlocking (spec #1552)', () => {
  beforeEach(async () => {
    setTestClock({ instant: NOW });
    await truncateAll();
    await buildModuleChurches();
    await buildKidsPrice();
  });

  afterEach(() => {
    resetClock();
  });

  it('clears the Lock and the automatic turn-off, and says a Lock had applied', async () => {
    await buildBlock({ start: -HOUR_MS, end: 3 * CAP_MS });
    const manager = buildManager(new DrizzleChurchModuleRepository({ db }));
    await asBilling((tx) => manager.requestLock({ churchId, at: NOW, tx }));
    await applyAt(manager, after(CAP_MS));
    await asBilling((tx) =>
      manager.turnOffAutomatically({
        churchId,
        modules: ['scheduling'],
        at: after(CAP_MS),
        tx,
      }),
    );

    const answer = await asBilling((tx) =>
      manager.unlock({ churchId, at: after(CAP_MS + HOUR_MS), tx }),
    );

    expect(answer).toEqual({ hadLock: true });
    expect(await stateOf()).toMatchObject({
      isOn: true,
      lockedSince: null,
      lockRequestedAt: null,
      offKind: 'requested',
      offRequestedAt: null,
    });
  });

  it('clears a waiting Lock and an automatic turn-off, and says no Lock had applied', async () => {
    await buildBlock({ start: -HOUR_MS, end: 3 * CAP_MS });
    const manager = buildManager(new DrizzleChurchModuleRepository({ db }));
    await asBilling(async (tx) => {
      await manager.requestLock({ churchId, at: NOW, tx });
      await manager.turnOffAutomatically({
        churchId,
        modules: ['scheduling'],
        at: NOW,
        tx,
      });
    });

    const answer = await asBilling((tx) =>
      manager.unlock({ churchId, at: after(HOUR_MS), tx }),
    );

    expect(answer).toEqual({ hadLock: false });
    expect(await stateOf()).toMatchObject({
      lockRequestedAt: null,
      offRequestedAt: null,
    });
  });

  it('leaves a requested turn-off waiting, and a Module already off off', async () => {
    const manager = buildManager(
      new DrizzleChurchModuleRepository({ db }),
      billingWith({
        findEarliestTurnOff: async ({ at }) =>
          addMilliseconds({ instant: at, milliseconds: DAY_MS }),
      }),
    );
    await asBilling((tx) => manager.requestLock({ churchId, at: NOW, tx }));
    await manager.update({
      churchId,
      actorId: UserId.from('ada'),
      changes: [{ module: 'scheduling', isOn: false }],
      logError: () => {},
    });

    await asBilling((tx) => manager.unlock({ churchId, at: NOW, tx }));

    expect(await stateOf()).toMatchObject({
      isOn: true,
      lockRequestedAt: null,
      offKind: 'requested',
      offRequestedById: 'ada',
    });

    await applyAt(manager, after(DAY_MS));
    await asBilling((tx) =>
      manager.unlock({ churchId, at: after(DAY_MS), tx }),
    );
    expect((await stateOf())?.isOn).toBe(false);
  });
});

describe('a request decided from the state after Billing cleared it (spec #1552)', () => {
  beforeEach(async () => {
    setTestClock({ instant: NOW });
    await truncateAll();
    await buildModuleChurches();
    await buildKidsPrice();
  });

  afterEach(() => {
    resetClock();
  });

  it('never replaces the automatic turn-off Billing asked for while clearing it', async () => {
    const repository = new DrizzleChurchModuleRepository({ db });
    let manager: DbChurchModuleManager;
    const real = buildBilling();
    let asked = false;
    const billing = billingWith({
      // Billing's own overdue Bill, found while clearing: it asks the
      // automatic turn-off once, whose own clearance comes back here.
      beforeModulesChange: async (input) => {
        if (asked) return real.beforeModulesChange(input);
        asked = true;
        await manager.turnOffAutomatically({
          churchId,
          modules: ['scheduling'],
          at: input.at,
          tx: input.tx,
        });
        return real.beforeModulesChange(input);
      },
    });
    manager = buildManager(repository, billing);

    await manager.update({
      churchId,
      actorId: UserId.from('ada'),
      changes: [{ module: 'scheduling', isOn: false }],
      logError: () => {},
    });

    expect(await stateOf()).toMatchObject({
      isOn: true,
      offKind: 'automatic',
      offRequestedById: null,
    });
    expect(await auditsOf()).toEqual([]);
  });
});

describe('dated: a server down over D+15 (spec #1552, 2027, America/Sao_Paulo)', () => {
  /** A block's start or end, which `buildBlock` counts from `NOW`. */
  const fromNow = (value: string) =>
    millisecondsBetween({ start: NOW, end: parseInstant({ value }) });
  /** Mon 25/01 20:00 in São Paulo: the first run after the outage asks the Lock. */
  const ASKED = parseInstant({ value: '2027-01-25T23:00:00.000Z' });

  beforeEach(async () => {
    setTestClock({ instant: NOW });
    await truncateAll();
    await buildModuleChurches();
    await buildKidsPrice();
    // A prayer meeting 19:30–21:30, served with 30 min Prep and Wrap-up.
    const { id: blockId } = await buildBlock({
      start: fromNow('2027-01-25T22:30:00.000Z'),
      end: fromNow('2027-01-26T00:30:00.000Z'),
    });
    await buildServingMinistry({
      name: 'Intercessão',
      blockId,
      prepMinutes: 30,
      wrapUpMinutes: 30,
    });
  });

  afterEach(() => {
    resetClock();
  });

  it('the Lock asked at 20:00 waits until Tue 26/01 20:00 at the latest, applies at 22:00 and not before, telling Billing once', async () => {
    const { billing, told } = recordingBilling();
    const manager = buildManager(
      new DrizzleChurchModuleRepository({ db }),
      billing,
    );
    setTestClock({ instant: ASKED });
    await asBilling((tx) => manager.requestLock({ churchId, at: ASKED, tx }));

    expect(await stateOf()).toMatchObject({
      lockedSince: null,
      lockRequestedAt: toDate({ instant: ASKED }),
      // Tue 26/01 20:00 in São Paulo.
      lockLatestAt: new Date('2027-01-26T23:00:00.000Z'),
    });

    // 21:59: the Wrap-up still runs.
    await applyAt(manager, parseInstant({ value: '2027-01-26T00:59:00.000Z' }));
    expect((await stateOf())?.lockedSince).toBeNull();

    // 22:00: the Wrap-up has ended.
    const ended = parseInstant({ value: '2027-01-26T01:00:00.000Z' });
    await applyAt(manager, ended);
    await applyAt(manager, parseInstant({ value: '2027-01-26T01:01:00.000Z' }));

    expect(await stateOf()).toMatchObject({
      isOn: true,
      lockedSince: toDate({ instant: ended }),
      lockRequestedAt: null,
      lockLatestAt: null,
    });
    expect(told).toEqual([['locked', 'scheduling', ended]]);
  });
});
