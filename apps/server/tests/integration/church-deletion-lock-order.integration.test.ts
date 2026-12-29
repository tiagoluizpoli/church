import {
  accessGrant,
  church,
  member,
  moduleTrial,
  organization,
} from '@church/db';
import { parseCalendarDay, resetClock, setTestClock } from '@lunalabs/time';
import { and, eq } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { DrizzleCourtesyRepository } from '@/modules/billing/infrastructure/repositories/drizzle-courtesy.repository';
import { DrizzleMemberCountRepository } from '@/modules/billing/infrastructure/repositories/drizzle-member-count.repository';
import { DrizzleModuleTrialRepository } from '@/modules/billing/infrastructure/repositories/drizzle-module-trial.repository';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  buildBillChurch,
  buildPrices,
  saoPaulo,
  setHighestCount,
} from '@/tests/test-support/bills';
import { raceOnLock } from '@/tests/test-support/church-lock-holder';
import { courtesyCommands, operator } from '@/tests/test-support/courtesy';
import {
  isHeldBefore,
  restoreWatchedCalls,
  untilWaitingOrDone,
  type WatchedCall,
  watchCall,
} from '@/tests/test-support/held-calls';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

/**
 * The operator deletes a whole Church while something of that Church is being
 * written (#2074), on real connections. Every side takes the Church first, so
 * one waits for the other and none ends in a deadlock.
 */

const CHURCH = 'c0044444-4444-4444-8444-444444444444';
const SLUG = 'exclusao-corrida';
const OWNER = `${SLUG}-owner`;
const DELETED = expect.objectContaining({
  kind: 'deleted',
  deletedChurchIds: [CHURCH],
});
const day = (value: string) => parseCalendarDay({ value });

let server: UserHeaderApp;

beforeAll(async () => {
  server = await startUserHeaderApp();
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  await truncateAll();
  await buildPrices();
  setTestClock({ instant: saoPaulo('2027-02-01 00:00') });
  await operator('setup-identity', '--environment', 'staging');
  await buildBillChurch({
    id: CHURCH,
    slug: SLUG,
    trialStartDay: day('2026-01-01'),
  });
  // Only its Owner is left: the one Church the operator may delete whole.
  const admin = `${SLUG}-admin`;
  await db.delete(accessGrant).where(eq(accessGrant.userId, admin));
  await db
    .delete(member)
    .where(and(eq(member.userId, admin), eq(member.organizationId, CHURCH)));
});

afterEach(() => {
  restoreWatchedCalls();
  resetClock();
});

const operatorDeletes = () =>
  server.root.operatorAccountDeletion.deleteAccountByOperator({
    userId: UserId.from(OWNER),
    deletedChurchIds: [ChurchId.from(CHURCH)],
  });

async function churchIsGone() {
  const rows = await db
    .select({ id: church.id })
    .from(church)
    .where(eq(church.id, CHURCH));
  return rows.length === 0;
}

/** The Church Settings page's save. */
const saveSettings = () =>
  server.call({
    as: OWNER,
    church: CHURCH,
    method: 'PUT',
    path: '/church-settings',
    payload: {
      name: 'Igreja Renomeada',
      website: '',
      accentColor: null,
      addresses: [],
      socialLinks: [],
      contacts: [],
      contactGroups: [],
      legalProfile: { legalName: null, cnpj: null, isPublic: false },
    },
  });

describe('a settings save while the operator deletes the Church', () => {
  it('waits for the Church before writing anything of it', async () => {
    const [deleted, saved] = (await raceOnLock({
      lock: {
        text: 'SELECT id FROM church WHERE id = $1 FOR NO KEY UPDATE',
        values: [CHURCH],
      },
      waitingFor: '"church"',
      racers: [operatorDeletes, saveSettings],
    })) as [unknown, Awaited<ReturnType<typeof saveSettings>>];

    expect(deleted).toEqual(DELETED);
    // The Church is gone; a deadlock would answer 500.
    expect(saved.statusCode).toBe(404);
    expect(await churchIsGone()).toBe(true);
  });

  it('saved first: the save stands until the deletion that waited', async () => {
    const [saved, deleted] = (await raceOnLock({
      lock: {
        text: 'SELECT id FROM church WHERE id = $1 FOR NO KEY UPDATE',
        values: [CHURCH],
      },
      waitingFor: '"church"',
      racers: [saveSettings, operatorDeletes],
    })) as [Awaited<ReturnType<typeof saveSettings>>, unknown];

    expect(saved.statusCode).toBe(200);
    expect(deleted).toEqual(DELETED);
    const left = await db
      .select({ id: organization.id })
      .from(organization)
      .where(eq(organization.id, CHURCH));
    expect(left).toEqual([]);
  });
});

describe('a money notice while the operator deletes the Church', () => {
  /** Runs every due job; the watched one stops once it wrote its own row. */
  async function raceWithDeletion({ written }: { written: WatchedCall }) {
    const errors: unknown[] = [];
    const running = server.root.timedWork.runner.runDue({
      logError: (...entry: unknown[]) => errors.push(entry),
    });
    expect(await isHeldBefore(written, running)).toBe(true);
    const deleting = operatorDeletes();
    await untilWaitingOrDone(deleting);
    written.release();
    const [deleted] = await Promise.allSettled([deleting, running]);

    expect(deleted).toEqual({ status: 'fulfilled', value: DELETED });
    expect(errors).toEqual([]);
    expect(await churchIsGone()).toBe(true);
  }

  it('of a Courtesy that ends', async () => {
    await courtesyCommands(SLUG).grant('2027-06-30');
    setTestClock({ instant: saoPaulo('2027-05-31 08:00') });
    await raceWithDeletion({
      written: watchCall({
        prototype: DrizzleCourtesyRepository.prototype,
        method: 'markNoticeSent',
        label: 'written',
        events: [],
        hold: 'after',
      }),
    });
  });

  it('of a Trial that ends', async () => {
    await db
      .update(moduleTrial)
      .set({
        lastDay: new Date('2027-06-02'),
        chargeableFrom: new Date('2027-06-03'),
      })
      .where(eq(moduleTrial.churchId, CHURCH));
    setTestClock({ instant: saoPaulo('2027-05-26 09:00') });
    await raceWithDeletion({
      written: watchCall({
        prototype: DrizzleModuleTrialRepository.prototype,
        method: 'markNoticeSent',
        label: 'written',
        events: [],
        hold: 'after',
      }),
    });
  });

  it('of a Member Range about to be passed', async () => {
    await setHighestCount({
      churchId: CHURCH,
      month: day('2027-04-01'),
      count: 451,
    });
    setTestClock({ instant: saoPaulo('2027-04-20 09:00') });
    await raceWithDeletion({
      written: watchCall({
        prototype: DrizzleMemberCountRepository.prototype,
        method: 'saveCount',
        label: 'written',
        events: [],
        hold: 'after',
      }),
    });
  });
});
