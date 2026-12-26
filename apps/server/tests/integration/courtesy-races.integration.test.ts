import { memberCount, moduleTrial } from '@church/db';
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
  vi,
} from 'vitest';
import type { ListCourtesyEndingsDueInput } from '@/modules/billing/domain/contracts/infrastructure/courtesy.repository';
import { DrizzleCourtesyRepository } from '@/modules/billing/infrastructure/repositories/drizzle-courtesy.repository';
import { DrizzleMemberCountRepository } from '@/modules/billing/infrastructure/repositories/drizzle-member-count.repository';
import { DrizzleModuleTrialRepository } from '@/modules/billing/infrastructure/repositories/drizzle-module-trial.repository';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  billedMonthsOf,
  buildBillChurch,
  buildIssueBillsJob,
  buildPrices,
  payUnpaidBills,
  runTimedWorkAt,
  saoPaulo,
  setHighestCount,
} from '@/tests/test-support/bills';
import {
  connect,
  raceOnChurchLock,
  waitForWaiters,
} from '@/tests/test-support/church-lock-holder';
import {
  courtesyActions,
  courtesyCommands,
  courtesyPeriods,
  operator,
  queued,
} from '@/tests/test-support/courtesy';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

// Spec #1554: a Courtesy granted at midnight on the 1st and the 1st's issuing,
// on real connections. Each reads the clock, or the periods, after the
// Church lock, so the month is free exactly when the Bill is not issued.

const day = (value: string) => parseCalendarDay({ value });
const CHURCH = 'c0033333-3333-4333-8333-333333333333';
const SLUG = 'cortesia-corrida';
const { grant, end } = courtesyCommands(SLUG);
const at = (wallClock: string) =>
  setTestClock({ instant: saoPaulo(wallClock) });
const LOCK_QUERY = 'from "church"%for no key update';

/** Runs `between` once, after the ending-notice job lists what is due and before it marks it. */
class EndMovesAfterTheList extends DrizzleCourtesyRepository {
  between: (() => Promise<unknown>) | undefined;

  override async listEndingsDue(input: ListCourtesyEndingsDueInput) {
    const due = await super.listEndingsDue(input);
    const between = this.between;
    this.between = undefined;
    if (due.length > 0 && between) await between();
    return due;
  }
}

const movingRepository = new EndMovesAfterTheList({ db });
const moduleTrialRepository = new DrizzleModuleTrialRepository({ db });
const memberCountRepository = new DrizzleMemberCountRepository({ db });
let server: UserHeaderApp;

beforeAll(async () => {
  server = await startUserHeaderApp({
    courtesyRepository: movingRepository,
    moduleTrialRepository,
    memberCountRepository,
  });
});

afterAll(async () => {
  await server.app.close();
});

/** Holds the Church lock on a connection of its own until `release`. */
async function holdLock() {
  const holder = await connect();
  await holder.query('BEGIN');
  await holder.query('SELECT id FROM church WHERE id = $1 FOR NO KEY UPDATE', [
    CHURCH,
  ]);
  return holder;
}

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
  for (const month of ['2027-03-01', '2027-04-01']) {
    await setHighestCount({ churchId: CHURCH, month: day(month), count: 212 });
  }
  setTestClock({ instant: saoPaulo('2027-03-01 00:05') });
  await buildIssueBillsJob().run();
  await payUnpaidBills({ churchId: CHURCH, paidOn: day('2027-03-02') });
});

afterEach(() => {
  vi.restoreAllMocks();
  resetClock();
});

describe('a Courtesy granted at midnight on the 1st', () => {
  it('starts when it gets the Church lock: one asked for before midnight and let in after it bills that month', async () => {
    const holder = await holdLock();
    try {
      // Asked for at 23:59 on Wed 31/03, let in at 00:01 on the 1st.
      at('2027-03-31 23:59');
      const granting = grant('2027-06-30');
      await waitForWaiters({ holder, count: 1, query: LOCK_QUERY });
      at('2027-04-01 00:01');
      await holder.query('COMMIT');
      expect(await granting).toContain('2027-04 will still be billed.');
    } finally {
      await holder.end();
    }

    setTestClock({ instant: saoPaulo('2027-04-01 00:05') });
    await buildIssueBillsJob().run();
    expect(await billedMonthsOf(CHURCH)).toContainEqual({
      month: '2027-04-01',
      hasBill: true,
    });
  });

  it('frees the month for an issuing run that waits behind it, reading the periods after the lock', async () => {
    const holder = await holdLock();
    try {
      // The grant's transaction, at 23:59 on Wed 31/03, not yet committed.
      await holder.query(
        `INSERT INTO courtesy_period (church_id, started_at, until)
         VALUES ($1, $2, '2027-06-30')`,
        [CHURCH, saoPaulo('2027-03-31 23:59')],
      );
      at('2027-04-01 00:00');
      const issuing = buildIssueBillsJob().run();
      await waitForWaiters({ holder, count: 1, query: LOCK_QUERY });
      await holder.query('COMMIT');
      await issuing;
    } finally {
      await holder.end();
    }

    expect(await courtesyPeriods()).toEqual([
      { until: '2027-06-30', noticeSent: false },
    ]);
    expect(await billedMonthsOf(CHURCH)).toContainEqual({
      month: '2027-04-01',
      hasBill: false,
    });
  });
});

describe('two Courtesy changes at once', () => {
  it('leave one period and a record of each, the second changing the first', async () => {
    setTestClock({ instant: saoPaulo('2027-04-20 10:00') });

    await raceOnChurchLock({
      churchId: CHURCH,
      racers: [() => grant('2027-06-30'), () => grant('2027-07-31')],
    });

    expect(await courtesyPeriods()).toEqual([
      { until: '2027-07-31', noticeSent: false },
    ]);
    // Both share one frozen instant, so their order in the log is not fixed:
    // the exact pair, the second's before being the first's after.
    const actions = (await courtesyActions()).map(
      ({ kind, before, after }) => ({ kind, before, after }),
    );
    expect(actions).toHaveLength(2);
    expect(actions).toEqual(
      expect.arrayContaining([
        {
          kind: 'courtesy_granted',
          before: {},
          after: { until: '2027-06-30' },
        },
        {
          kind: 'courtesy_granted',
          before: { until: '2027-06-30' },
          after: { until: '2027-07-31' },
        },
      ]),
    );
  });
});

describe('an end that moves while the ending notice is sent', () => {
  it('sends nothing for the old end, and the notice of the new one when due', async () => {
    setTestClock({ instant: saoPaulo('2027-03-31 23:00') });
    await grant('2027-06-30');
    // Extended between the job's list and its mark.
    movingRepository.between = () => grant('2027-08-31');

    await runTimedWorkAt(server, saoPaulo('2027-05-31 08:00'));
    expect(await queued('courtesy_ending')).toEqual([]);
    expect(await courtesyPeriods()).toEqual([
      { until: '2027-08-31', noticeSent: false },
    ]);

    // To the Owner, this Church's one billing contact.
    await runTimedWorkAt(server, saoPaulo('2027-08-01 08:00'));
    expect(await queued('courtesy_ending')).toEqual([
      expect.objectContaining({
        data: expect.objectContaining({ until: '2027-08-31' }),
      }),
    ]);
  });
});

describe('a Courtesy granted while a notice job runs', () => {
  it('sends no Trial notice and marks none, so the next one due still goes', async () => {
    // Trial to 02/06: costs money from 03/06, first charged on July's Bill.
    await db
      .update(moduleTrial)
      .set({
        lastDay: new Date('2027-06-02'),
        chargeableFrom: new Date('2027-06-03'),
      })
      .where(eq(moduleTrial.churchId, CHURCH));
    const noticesSent = async () => {
      const [row] = await db
        .select({ sent: moduleTrial.noticeDaysSent })
        .from(moduleTrial)
        .where(eq(moduleTrial.churchId, CHURCH));
      return row?.sent;
    };
    // Granted a minute into the run, once it read the Trials.
    const list = moduleTrialRepository.listNoticeStates.bind(
      moduleTrialRepository,
    );
    vi.spyOn(moduleTrialRepository, 'listNoticeStates').mockImplementationOnce(
      async (input) => {
        const states = await list(input);
        at('2027-05-26 09:01');
        await grant('2027-08-31');
        return states;
      },
    );

    await runTimedWorkAt(server, saoPaulo('2027-05-26 09:00'));
    expect(await courtesyPeriods()).toHaveLength(1);
    expect(await queued('trial_ending')).toEqual([]);
    expect(await noticesSent()).toEqual([]);

    at('2027-05-26 10:00');
    await end('2027-06-25');
    await runTimedWorkAt(server, saoPaulo('2027-06-01 09:00'));
    expect(await queued('trial_ending')).toHaveLength(1);
    expect(await noticesSent()).toEqual([1]);
  });

  it('sends no Member Range notice and marks none, so it goes once the ending notice went out', async () => {
    const noticesSent = async (month: string) => {
      const [row] = await db
        .select({ sent: memberCount.rangeNoticesSent })
        .from(memberCount)
        .where(
          and(
            eq(memberCount.churchId, CHURCH),
            eq(memberCount.month, new Date(month)),
          ),
        );
      return row?.sent;
    };
    // 451 of the 151–500 Range: past 90% of its end.
    const nearTheEnd = (month: string) =>
      setHighestCount({ churchId: CHURCH, month: day(month), count: 451 });
    await nearTheEnd('2027-04-01');
    // Granted a minute into the run, once it read the Churches.
    const list = memberCountRepository.listCountStates.bind(
      memberCountRepository,
    );
    vi.spyOn(memberCountRepository, 'listCountStates').mockImplementationOnce(
      async (input) => {
        const states = await list(input);
        at('2027-04-20 09:01');
        await grant('2027-06-30');
        return states;
      },
    );

    await runTimedWorkAt(server, saoPaulo('2027-04-20 09:00'));
    expect(await courtesyPeriods()).toHaveLength(1);
    expect(await queued('member_range_approaching')).toEqual([]);
    expect(await noticesSent('2027-04-01')).toEqual([]);

    // May in the same Range, far from its end: June crosses nothing.
    await setHighestCount({
      churchId: CHURCH,
      month: day('2027-05-01'),
      count: 212,
    });
    await runTimedWorkAt(server, saoPaulo('2027-05-31 08:00'));
    expect(await queued('courtesy_ending')).toHaveLength(1);
    await nearTheEnd('2027-06-01');
    await runTimedWorkAt(server, saoPaulo('2027-06-01 08:00'));
    expect(await queued('member_range_approaching')).toHaveLength(1);
    expect(await noticesSent('2027-06-01')).toEqual(['approaching:2']);
  });
});
