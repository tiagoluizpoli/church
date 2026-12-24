import { appConfig } from '@church/app-config';
import { outboxMessage, runtimeConfiguration } from '@church/db';
import { millisecondsBetween, toDate } from '@lunalabs/time';
import { and, eq, sql } from 'drizzle-orm';
import { beforeEach, expect } from 'vitest';
import { notificationNamedFields } from '@/main/di/notification-kinds';
import { RETENTION_SHARES } from '@/main/di/retention-shares';
import { BillSettler } from '@/modules/billing/application/bill-settler';
import { BillingModuleSwitch } from '@/modules/billing/application/billing-module-switch';
import { billingNotificationRequestDataSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import type { PaymentProvider } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import { DrizzleBillingAudienceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-billing-audience.repository';
import { DrizzleCourtesyRepository } from '@/modules/billing/infrastructure/repositories/drizzle-courtesy.repository';
import { DrizzleMemberCountRepository } from '@/modules/billing/infrastructure/repositories/drizzle-member-count.repository';
import { DrizzleModuleTrialRepository } from '@/modules/billing/infrastructure/repositories/drizzle-module-trial.repository';
import { DrizzlePriceTableRepository } from '@/modules/billing/infrastructure/repositories/drizzle-price-table.repository';
import { DrizzleTermsRepository } from '@/modules/billing/infrastructure/repositories/drizzle-terms.repository';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import { DbChurchModuleManager } from '@/modules/core/application/db-church-module-manager';
import { RunningTimeBlockReader } from '@/modules/core/application/running-time-block-reader';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleRunningTimeBlockRepository } from '@/modules/core/infrastructure/repositories/drizzle-running-time-block.repository';
import { DrizzleRuntimeConfigurationRepository } from '@/modules/core/infrastructure/repositories/drizzle-runtime-configuration.repository';
import type { ErrorReporter } from '@/shared/domain/contracts/infrastructure/error-reporter';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { testDb as db } from '@/tests/integration/repositories/setup';
import { buildBillIssuer } from '@/tests/test-support/bill-issuer';
import { buildBillingStanding } from '@/tests/test-support/billing-standing';
import { buildIssueBillsJob, saoPaulo } from '@/tests/test-support/bills';
import {
  CHURCH,
  chargesHarness,
  OWNER,
  SLUG,
} from '@/tests/test-support/charges-harness';
import { nullChurchIdentity } from '@/tests/test-support/church-identity-snapshotter';
import {
  buildBlock,
  buildPerson,
  buildServingMinistry,
  NOW,
  stateOf,
} from '@/tests/test-support/church-modules';
import {
  buildPayments,
  chargesOf,
  saveBillingProfile,
} from '@/tests/test-support/payments';
import { buildDrizzleServedModules } from '@/tests/test-support/served-modules';

export interface BuildLockingSideInput {
  provider: PaymentProvider;
  errorReporter: ErrorReporter;
}

/**
 * Core's Module manager and Billing's jobs wired to each other as the
 * composition root wires them, each run on its own: the races call one job
 * against another, each on its own connection, under the Church's lock.
 */
export function buildLockingSide({
  provider,
  errorReporter,
}: BuildLockingSideInput) {
  const churchModuleRepository = new DrizzleChurchModuleRepository({ db });
  const churchRepository = new DrizzleChurchRepository({ db });
  const billIssuer = buildBillIssuer({
    switchableModules: ['scheduling'],
    errorReporter,
  });
  const billing = new BillingModuleSwitch({
    // Every caller may see the bills.
    authorityManager: {
      decidePermission: async () => ({ allowed: true }),
    } as never,
    churchRepository,
    memberCountRepository: new DrizzleMemberCountRepository({ db }),
    moduleTrialRepository: new DrizzleModuleTrialRepository({ db }),
    courtesyRepository: new DrizzleCourtesyRepository({ db }),
    priceTableRepository: new DrizzlePriceTableRepository({ db }),
    termsRepository: new DrizzleTermsRepository({ db }),
    billingAudienceRepository: new DrizzleBillingAudienceRepository({ db }),
    notifications: new ChurchNotifications({
      outboxRepository: new DrizzleOutboxRepository({ db }),
      churchIdentity: nullChurchIdentity,
      schemas: billingNotificationRequestDataSchemas,
      namedFields: notificationNamedFields,
    }),
    billIssuer,
    billingStanding: buildBillingStanding(),
    churchModuleRepository,
    config: appConfig,
  });
  const manager = new DbChurchModuleManager({
    authorityManager: {
      decidePermission: async () => ({ allowed: true }),
    } as never,
    churchAccessRepository: new DrizzleChurchAccessRepository({ db }),
    churchModuleRepository,
    churchRepository,
    cycleRepository: new DrizzleCycleRepository({ db }),
    platformSettingsRepository: new DrizzleRuntimeConfigurationRepository({
      db,
    }),
    runningTimeBlockReader: new RunningTimeBlockReader({
      churchModuleRepository,
      runningTimeBlockRepository: new DrizzleRunningTimeBlockRepository({ db }),
      servedModules: buildDrizzleServedModules({ db }),
    }),
    unitOfWork: new DrizzleUnitOfWork({ db }),
    billing,
    switchableModules: ['scheduling'],
    retentionShares: RETENTION_SHARES,
    config: appConfig,
  });
  const payments = buildPayments({
    provider,
    errorReporter,
    moduleLockCommands: manager,
  });
  const jobNamed = (name: string) => {
    const job = payments.jobs.find((candidate) => candidate.name === name);
    if (!job) throw new Error(`No job ${name}`);
    return job;
  };
  return {
    manager,
    billIssuer,
    billSettler: new BillSettler({
      churchAccessRepository: new DrizzleChurchAccessRepository({ db }),
      billingStanding: buildBillingStanding(),
      moduleLockCommands: manager,
      billingAudienceRepository: new DrizzleBillingAudienceRepository({ db }),
      notifications: new ChurchNotifications({
        outboxRepository: new DrizzleOutboxRepository({ db }),
        churchIdentity: nullChurchIdentity,
        schemas: billingNotificationRequestDataSchemas,
        namedFields: notificationNamedFields,
      }),
    }),
    issueBills: buildIssueBillsJob({
      errorReporter,
      moduleLockCommands: manager,
    }),
    applyGrace: jobNamed('billing.apply-grace'),
    processPaymentEvents: jobNamed('billing.process-payment-events'),
  };
}

export const FINANCE = `${SLUG}-finance`;
export const ADMIN = `${SLUG}-admin`;

const LOCK_KINDS = [
  'billing_lock_applied',
  'billing_lock_applied_email',
  'billing_unlocked',
  'module_turned_off',
  'module_turned_off_automatically_email',
];

/** A wall clock in São Paulo as the database keeps it. */
export const dateAt = (wallClock: string) =>
  toDate({ instant: saoPaulo(wallClock) });

interface NotificationPayload {
  kind: string;
  to: { userId: string };
  data: Record<string, unknown>;
}

export interface QueuedLockNotice {
  id: string;
  /** `billing_lock_applied manager → charges-a-admin`. */
  line: string;
  data: Record<string, unknown>;
}

/** Every Lock, unlock and turn-off notice queued so far, by kind, audience, reason and addressee. */
export async function lockNotices(): Promise<QueuedLockNotice[]> {
  // list-order: sorted below by what each row says, not by when it was queued
  const rows = await db
    .select({ id: outboxMessage.id, payload: outboxMessage.payload })
    .from(outboxMessage)
    .where(eq(outboxMessage.kind, 'notification'));
  return rows
    .flatMap(({ id, payload }) => {
      const { kind, to, data } = payload as NotificationPayload;
      if (!LOCK_KINDS.includes(kind)) return [];
      const words = [kind, data.audience, data.reason].filter(
        (word) => typeof word === 'string',
      );
      return [{ id, line: `${words.join(' ')} → ${to.userId}`, data }];
    })
    .toSorted((a, b) => a.line.localeCompare(b.line));
}

export const lockLines = async () =>
  (await lockNotices()).map(({ line }) => line);

/** The Owner and Finance's notices of one kind, in lockNotices()' order. */
export const toContacts = (what: string) =>
  [`${what} → ${OWNER}`, `${what} → ${FINANCE}`].toSorted();

export const LOCK_BELLS = [
  ...toContacts('billing_lock_applied billing'),
  ...toContacts('billing_lock_applied_email'),
  `billing_lock_applied manager → ${ADMIN}`,
].toSorted();
export const UNLOCK_BELLS = toContacts('billing_unlocked');
export const AUTOMATIC_OFF_BELLS = [
  ...toContacts('module_turned_off billing automatic'),
  ...toContacts('module_turned_off_automatically_email'),
  `module_turned_off manager automatic → ${ADMIN}`,
].toSorted();
export const REQUESTED_OFF_BELLS = [
  ...toContacts('module_turned_off billing'),
  `module_turned_off manager → ${ADMIN}`,
].toSorted();

/** The last notices still queued: the Lock waits for one of their bells (#1918). */
export const isWaitingLastNotice = and(
  eq(outboxMessage.status, 'pending'),
  sql`coalesce(${outboxMessage.payload}->'data', ${outboxMessage.payload})->>'stage' = 'last'`,
);

/** Volunteer Scheduling's Lock and turn-off facts, as Core keeps them. */
export async function schedulingState() {
  const row = await stateOf(CHURCH);
  if (!row) throw new Error('No Volunteer Scheduling row');
  return {
    isOn: row.isOn,
    lockedSince: row.lockedSince,
    lockRequestedAt: row.lockRequestedAt,
    offRequestedAt: row.offRequestedAt,
    offKind: row.offKind,
  };
}

/** On, with no Lock and no turn-off, applied or waiting. */
export const UNLOCKED_ON = {
  isOn: true,
  lockedSince: null,
  lockRequestedAt: null,
  offRequestedAt: null,
  offKind: 'requested',
};

export const lockedSince = (wallClock: string) => ({
  ...UNLOCKED_ON,
  lockedSince: dateAt(wallClock),
});

/** Off, with nothing waiting. */
export const OFF = { ...UNLOCKED_ON, isOn: false };

/** The notice days of a Bill due Sun 10/01: first, reminder and last (naming Mon 25/01). */
export const NOTICE_DAYS = [
  '2027-01-14 09:00',
  '2027-01-17 09:00',
  '2027-01-22 09:00',
];

export const setGracePeriod = (value: unknown) =>
  db
    .insert(runtimeConfiguration)
    .values({ code: 'billing_grace_period_days', value })
    .onConflictDoUpdate({ target: runtimeConfiguration.code, set: { value } });

export interface BuildServedBlockInput {
  /** São Paulo's wall clocks. */
  start: string;
  end: string;
  /** Its Prep and its Wrap-up, each. */
  servedMinutes: number;
}

/** A block of the Church, served by one Ministry with that Prep and Wrap-up. */
export async function buildServedBlock({
  start,
  end,
  servedMinutes,
}: BuildServedBlockInput) {
  const fromNow = (wallClock: string) =>
    millisecondsBetween({ start: NOW, end: saoPaulo(wallClock) });
  const { id: blockId } = await buildBlock({
    churchId: CHURCH,
    start: fromNow(start),
    end: fromNow(end),
  });
  await buildServingMinistry({
    churchId: CHURCH,
    name: 'Intercessão',
    blockId,
    prepMinutes: servedMinutes,
    wrapUpMinutes: servedMinutes,
  });
}

/** The vigil, 22:00 Sun 31/01 → 01:00 Mon 01/02, served with 30 min Prep and Wrap-up. */
export const buildVigil = () =>
  buildServedBlock({
    start: '2027-01-31 22:00',
    end: '2027-02-01 01:00',
    servedMinutes: 30,
  });

/**
 * The charges harness for the Lock suites, with a Grace Period of 15 and the
 * steps every Lock case starts from. Call it at a test file's top level.
 * `tick` also delivers a last notice it queued, as the running server does;
 * `tickUndelivered` is an outbox that stands still.
 */
export function lockHarness() {
  const harness = chargesHarness();
  const { app, at, deliver, buildPaying, billIdOf, steerable } = harness;
  const tickUndelivered = harness.tick;

  beforeEach(async () => {
    await setGracePeriod(15);
  });

  /** Runs every job of the server once, then the outbox when a last notice waits. */
  async function tick(wallClock: string) {
    await tickUndelivered(wallClock);
    // list-order: an existence test, whose one row is never ordered
    const [waiting] = await db
      .select({ id: outboxMessage.id })
      .from(outboxMessage)
      .where(isWaitingLastNotice)
      .limit(1);
    if (waiting) await app().root.outboxDrainer.drainOnce({ limit: 100 });
  }

  /** Runs every job of the server once at each wall clock, in order. */
  async function ticks(...wallClocks: string[]) {
    for (const wallClock of wallClocks) await tick(wallClock);
  }

  /** A payment event delivered at that wall clock and applied by the server's own jobs. */
  async function learn(wallClock: string, eventId: string) {
    at(wallClock);
    expect((await deliver(eventId)).statusCode).toBe(200);
    await tick(wallClock);
  }

  /** The Owner and Finance beside the Owner and Admin buildPaying makes. */
  const withFinance = () =>
    buildPerson({ key: FINANCE, church: CHURCH, roles: ['finance'] });

  /** The payer saved on 20/12, January's Bill (due Sun 10/01) issued and charged on 01/01. */
  async function chargedJanuary() {
    await buildPaying();
    await withFinance();
    at('2026-12-20 10:00');
    await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
    await ticks('2027-01-01 00:05', '2027-01-01 00:07');
    const billId = await billIdOf('2027-01-01');
    const [charge] = await chargesOf(billId);
    if (!charge) throw new Error('January was not charged');
    return { billId, chargeId: charge.reference };
  }

  /**
   * January's Bill with its payer saved on 20/12, but the provider down until
   * its first charge on Sat 16/01: its Grace Period starts then, the Lock on
   * Sun 31/01.
   */
  async function chargedJanuaryFrom16th() {
    await buildPaying();
    await withFinance();
    at('2026-12-20 10:00');
    await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
    steerable.steer('createCharge', async () => {
      throw new Error('The provider is down');
    });
    await ticks('2027-01-01 00:05', '2027-01-01 00:07');
    steerable.release('createCharge');
    await tick('2027-01-16 09:00');
    const [charge] = await chargesOf(await billIdOf('2027-01-01'));
    if (!charge) throw new Error('January was not charged');
  }

  return {
    ...harness,
    tick,
    tickUndelivered,
    ticks,
    learn,
    withFinance,
    chargedJanuary,
    chargedJanuaryFrom16th,
  };
}
