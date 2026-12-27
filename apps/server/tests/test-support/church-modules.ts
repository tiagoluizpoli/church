import {
  accessGrant,
  actuallyServes,
  churchModule,
  cycle,
  event,
  eventTimeBlock,
  identityAudit,
  ministrySchedulingSettings,
  moduleTrial,
  termsAcceptance,
} from '@church/db';
import { getIntegrationDatabaseUrl } from '@church/db/integration-database-url';
import {
  addMilliseconds,
  type Instant,
  parseInstant,
  toDate,
} from '@lunalabs/time';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import pg from 'pg';
import { expect } from 'vitest';
import type { UserHeaderApp } from './user-header-app';
import { buildChurch, buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { buildMinistry } from '@/seeds/builders/ministry';
import { testDb as db } from '@/tests/integration/repositories/setup';
import { buildLaunchPrices } from '@/tests/test-support/price-table';

export const CHURCH = '93333333-3333-4333-8333-333333333333';
export const OTHER_CHURCH = '94444444-4444-4444-8444-444444444444';
/** A Sunday, 07:00 in São Paulo. */
export const NOW = parseInstant({ value: '2026-11-01T10:00:00.000Z' });
export const MINUTE_MS = 60 * 1000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

/**
 * The Trial the seed builder starts with each Church on `NOW`'s day, at 00:00
 * on 01/11 in São Paulo: free to 30/11, costing money from 01/12.
 */
export const SEEDED_TRIAL = {
  trial: { startedAt: '2026-11-01T03:00:00.000Z', lastDay: '2026-11-30' },
  chargeableFrom: '2026-12-01',
};

/** What `getChurchModules` says of a Module's data before any warning (spec #1555). */
export const NO_DATA_RETENTION = {
  dataRetention: {
    periodMonths: 12,
    deletionOn: null,
    toldDeletionOn: null,
    deletedOn: null,
  },
};

/** The same of an off Module: the day its data goes, the first warning still far. */
export const dataRetentionTo = (deletionOn: string) => ({
  dataRetention: { ...NO_DATA_RETENTION.dataRetention, deletionOn },
});

/** The retention columns of a `church_module` row no warning has touched. */
export const NO_RETENTION_MARKS = {
  retentionFrom: null,
  retentionDeletionOn: null,
  retentionFirstQueuedAt: null,
  retentionLastQueuedAt: null,
  retentionFirstWarnedAt: null,
  retentionLastWarnedAt: null,
  dataDeletedAt: null,
};

export const after = (ms: number): Instant =>
  addMilliseconds({ instant: NOW, milliseconds: ms });
export const dateAfter = (ms: number): Date => toDate({ instant: after(ms) });

export interface ModulePersonInput {
  key: string;
  church?: string;
  roles?: string[];
}

export async function buildPerson({
  key,
  church = CHURCH,
  roles = [],
}: ModulePersonInput) {
  await buildUser({ db, id: key, name: key, email: `${key}@modules.test` });
  await buildChurchMembership({
    db,
    id: `m-${key}`,
    churchId: church,
    userId: key,
    accessLevel: 'member',
  });
  // Granted directly: built as an admin, a Church's first one is its Owner.
  for (const role of roles) {
    await db
      .insert(accessGrant)
      .values({ churchId: church, userId: key, role });
  }
}

/**
 * Two Churches: Olga owns the first, Ada and Abe are its Admins; Bea owns the
 * other. With the launch prices, so a paid Module can be turned on.
 */
export async function buildModuleChurches() {
  await buildLaunchPrices();
  for (const [id, slug] of [
    [CHURCH, 'modules-a'],
    [OTHER_CHURCH, 'modules-b'],
  ] as const) {
    await buildChurch({
      db,
      id,
      name: slug,
      slug,
      timezone: 'America/Sao_Paulo',
    });
  }
  await buildPerson({ key: 'olga', roles: ['owner'] });
  await buildPerson({ key: 'ada', roles: ['admin'] });
  await buildPerson({ key: 'abe', roles: ['admin'] });
  await buildPerson({ key: 'pat' });
  await buildPerson({ key: 'bea', church: OTHER_CHURCH, roles: ['owner'] });
}

export interface ModuleCaller {
  as?: string;
  church?: string;
}

export interface ChangeInput extends ModuleCaller {
  changes: unknown;
  /** The Terms version the caller accepts with the changes. */
  acceptedTermsVersion?: string;
}

export interface SwitchInput extends ModuleCaller {
  isOn: boolean;
}

/** The three operations, as a caller of one server asks them. */
export function moduleCalls(server: () => UserHeaderApp) {
  return {
    read: ({ as = 'ada', church = CHURCH }: ModuleCaller = {}) =>
      server().call({
        as,
        church,
        method: 'GET',
        path: '/church-settings/modules',
      }),
    change: ({
      as = 'ada',
      church = CHURCH,
      changes,
      acceptedTermsVersion,
    }: ChangeInput) =>
      server().call({
        as,
        church,
        method: 'PATCH',
        path: '/church-settings/modules',
        payload: { changes, acceptedTermsVersion },
      }),
    turn: ({ as = 'ada', church = CHURCH, isOn }: SwitchInput) =>
      server().call({
        as,
        church,
        method: 'PATCH',
        path: '/church-settings/modules',
        payload: { changes: [{ module: 'scheduling', isOn }] },
      }),
    cancel: ({
      as = 'ada',
      church = CHURCH,
      module = 'scheduling',
    }: ModuleCaller & { module?: string } = {}) =>
      server().call({
        as,
        church,
        method: 'DELETE',
        path: `/church-settings/modules/${module}/turn-off`,
      }),
  };
}

/** The Church's stored row for Volunteer Scheduling. */
export async function stateOf(churchId = CHURCH) {
  const [row] = await db
    .select()
    .from(churchModule)
    .where(
      and(
        eq(churchModule.churchId, churchId),
        eq(churchModule.module, 'scheduling'),
      ),
    );
  return row;
}

/** The Church's stored Trial rows, as the database has them. */
export const trialsOf = (churchId = CHURCH) =>
  db
    .select()
    .from(moduleTrial)
    .where(eq(moduleTrial.churchId, churchId))
    .orderBy(asc(moduleTrial.module));

/** Every Module that is on with no Trial row, in any Church: none may be. */
export async function modulesOnWithoutTrial() {
  return await db
    .select({ churchId: churchModule.churchId, module: churchModule.module })
    .from(churchModule)
    .leftJoin(
      moduleTrial,
      and(
        eq(moduleTrial.churchId, churchModule.churchId),
        eq(moduleTrial.module, churchModule.module),
      ),
    )
    .where(and(eq(churchModule.isOn, true), isNull(moduleTrial.churchId)));
}

/** A Church that never had Volunteer Scheduling on: no row, no Trial. */
export async function neverTurnedOn(churchId = CHURCH) {
  await db.delete(churchModule).where(eq(churchModule.churchId, churchId));
  await db.delete(moduleTrial).where(eq(moduleTrial.churchId, churchId));
}

/** The Church's stored Terms acceptances, as the database has them. */
export const termsAcceptancesOf = (churchId = CHURCH) =>
  db
    .select()
    .from(termsAcceptance)
    .where(eq(termsAcceptance.churchId, churchId))
    .orderBy(asc(termsAcceptance.version));

/** A Church whose Owner never accepted the Terms, as one from before them. */
export async function termsNeverAccepted(churchId = CHURCH) {
  await db
    .delete(termsAcceptance)
    .where(eq(termsAcceptance.churchId, churchId));
}

/**
 * The Church's audit rows as they were written: a fixed clock ties their times.
 * By the transaction that wrote the row, then its command: a change gets its
 * transaction id once it holds the Church lock. Never by `ctid`, a place in the
 * table, which a vacuum hands from a deleted row to a later one.
 */
export const auditsOf = (churchId = CHURCH) =>
  db
    .select()
    .from(identityAudit)
    .where(eq(identityAudit.churchId, churchId))
    .orderBy(
      asc(sql`${identityAudit}.xmin::text::bigint`),
      asc(sql`${identityAudit}.cmin::text::bigint`),
    );

export const actionsOf = async (churchId = CHURCH) =>
  (await auditsOf(churchId)).map(({ action, actorId }) => [action, actorId]);

/**
 * Replays the audit from a Church that starts on, and expects the stored state
 * to be where it ends: no row says something the other doesn't.
 */
export async function expectAuditTellsTheState(churchId = CHURCH) {
  let told = { isOn: true, waitingFor: null as string | null };
  let changedAt: Date | undefined;
  for (const { action, actorId, timestamp } of await auditsOf(churchId)) {
    switch (action) {
      case 'module_turned_on':
        expect(told).toEqual({ isOn: false, waitingFor: null });
        told = { isOn: true, waitingFor: null };
        changedAt = timestamp;
        break;
      case 'module_turn_off_requested':
        expect(told).toEqual({ isOn: true, waitingFor: null });
        told = { isOn: true, waitingFor: actorId };
        break;
      case 'module_turn_off_cancelled':
        expect(told.waitingFor).not.toBeNull();
        told = { isOn: true, waitingFor: null };
        break;
      case 'module_turned_off':
        expect(told.isOn).toBe(true);
        told = { isOn: false, waitingFor: null };
        changedAt = timestamp;
        break;
      default:
        break;
    }
  }
  const state = await stateOf(churchId);
  expect({
    isOn: state?.isOn,
    waitingFor: state?.offRequestedById ?? null,
  }).toEqual(told);
  // An automatic turn-off is Billing's, with no actor, and never audited; the
  // kind only means something while one waits.
  const waitsAsAsked =
    state?.offRequestedAt !== null && state?.offKind === 'requested';
  expect(waitsAsAsked).toBe(told.waitingFor !== null);
  if (changedAt) expect(state?.changedAt).toEqual(changedAt);
}

export interface BuildBlockInput {
  churchId?: string;
  /** Milliseconds from `NOW`. */
  start: number;
  end: number;
  cycleState?: (typeof cycle.$inferInsert)['state'];
  eventStatus?: (typeof event.$inferInsert)['status'];
  blockStatus?: (typeof eventTimeBlock.$inferInsert)['status'];
  isHidden?: boolean;
}

/** One EventTimeBlock in an Event of its own, in the Church's one Cycle. */
export async function buildBlock({
  churchId = CHURCH,
  start,
  end,
  cycleState = 'open',
  eventStatus = 'scheduled',
  blockStatus,
  isHidden,
}: BuildBlockInput) {
  const [existing] = await db
    .select()
    .from(cycle)
    .where(eq(cycle.churchId, churchId));
  const [built] = existing
    ? [existing]
    : await db
        .insert(cycle)
        .values({
          churchId,
          name: 'Novembro',
          startDate: new Date('2026-11-01Z'),
          endDate: new Date('2026-11-30Z'),
          state: cycleState,
        })
        .returning();
  const [builtEvent] = await db
    .insert(event)
    .values({
      churchId,
      cycleId: built?.id ?? '',
      title: 'Culto',
      start: dateAfter(start),
      end: dateAfter(end),
      status: eventStatus,
    })
    .returning();
  const [block] = await db
    .insert(eventTimeBlock)
    .values({
      churchId,
      eventId: builtEvent?.id ?? '',
      startTime: dateAfter(start),
      endTime: dateAfter(end),
      label: 'Manhã',
      status: blockStatus,
      isHidden,
    })
    .returning();
  if (!block) throw new Error('The block was not built.');
  return block;
}

export interface BuildServingMinistryInput {
  churchId?: string;
  name: string;
  blockId: string;
  prepMinutes: number;
  wrapUpMinutes: number;
}

/** A Ministry that serves this block, with its Prep and Wrap-up. */
export async function buildServingMinistry({
  churchId = CHURCH,
  name,
  blockId,
  prepMinutes,
  wrapUpMinutes,
}: BuildServingMinistryInput) {
  const { id: ministryId } = await buildMinistry({
    db,
    churchId,
    name,
  });
  await db
    .update(ministrySchedulingSettings)
    .set({ prepMinutes, wrapUpMinutes })
    .where(eq(ministrySchedulingSettings.ministryId, ministryId));
  await db
    .insert(actuallyServes)
    .values({ churchId, ministryId, eventTimeBlockId: blockId });
  return ministryId;
}

/** A connection of its own to the test database. */
export async function connect() {
  const client = new pg.Client({
    connectionString: getIntegrationDatabaseUrl(),
  });
  await client.connect();
  return client;
}

/** Holds a Church's lock on a connection of its own, until released. */
export async function holdChurchLock(churchId = CHURCH) {
  const holder = await connect();
  await holder.query('BEGIN');
  await holder.query('SELECT id FROM church WHERE id = $1 FOR NO KEY UPDATE', [
    churchId,
  ]);
  return async () => {
    await holder.query('COMMIT');
    await holder.end();
  };
}

interface BuildWaitingChurchesInput {
  count: number;
}

/**
 * Churches whose turn-off waits, all until the same moment, one the driver's
 * milliseconds can't hold. Their ids follow their position.
 */
export async function buildWaitingChurches({
  count,
}: BuildWaitingChurchesInput) {
  const ids = Array.from(
    { length: count },
    (_, index) => `95555555-5555-4555-8555-${String(index).padStart(12, '0')}`,
  );
  for (const [index, id] of ids.entries()) {
    const name = `waiting-${index}`;
    await buildChurch({ db, id, name, slug: name, timezone: 'UTC' });
  }
  await db
    .update(churchModule)
    .set({
      offKind: 'requested',
      offRequestedAt: dateAfter(-HOUR_MS),
      offLatestAt: sql`${after(DAY_MS)}::timestamptz + interval '7 microseconds'`,
      offRequestedById: 'ada',
    })
    .where(inArray(churchModule.churchId, ids));
  return ids;
}
