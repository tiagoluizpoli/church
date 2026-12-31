import {
  charge,
  churchModule,
  courtesyPeriod,
  moduleTrial,
  organization,
} from '@church/db';
import {
  parseCalendarDay,
  resetClock,
  setTestClock,
  toDate,
} from '@lunalabs/time';
import { eq, sql } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import { runbookQuery } from '@/tests/test-support/billing-switch-runbook';
import {
  billedMonthsOf,
  billFor,
  billsOf,
  buildBillChurch,
  buildPrices,
  dropPrice,
  fullLine,
  payUnpaidBills,
  runTimedWorkAt,
  saoPaulo,
  setHighestCount,
} from '@/tests/test-support/bills';
import {
  buildPerson,
  moduleCalls,
  neverTurnedOn,
} from '@/tests/test-support/church-modules';
import {
  COURTESY_REASON,
  courtesyActions,
  courtesyCommands,
  courtesyEmails,
  courtesyPeriods,
  operator,
  queued,
} from '@/tests/test-support/courtesy';
import { insertDueBill } from '@/tests/test-support/overdue-bills';
import { saveBillingProfile } from '@/tests/test-support/payments';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

// Spec #1554, table B: 2027 in São Paulo, Volunteer Scheduling at R$ 99
// (151–500, a count of 212). Every case runs through the operator command,
// the server's own Timed work and HTTP.

const day = (value: string) => parseCalendarDay({ value });
const CHURCH = 'c0011111-1111-4111-8111-111111111111';
const SLUG = 'cortesia';
const OWNER = `${SLUG}-owner`;
const ADMIN = `${SLUG}-admin`;
const FIN = `${SLUG}-fin`;

let server: UserHeaderApp;
const { read, turn } = moduleCalls(() => server);
const at = (wallClock: string) =>
  setTestClock({ instant: saoPaulo(wallClock) });
const tick = (wallClock: string) => runTimedWorkAt(server, saoPaulo(wallClock));

const { grant, end } = courtesyCommands(SLUG);
const target = ['--environment', 'staging', '--church', SLUG];
const periods = courtesyPeriods;

const getBilling = async () => {
  const res = await server.call({
    as: OWNER,
    church: CHURCH,
    method: 'GET',
    path: '/billing',
  });
  expect(res.statusCode, res.body).toBe(200);
  return res.json();
};

const previewNextBill = async () => {
  const res = await server.call({
    as: OWNER,
    church: CHURCH,
    method: 'POST',
    path: '/church-settings/modules/next-bill',
    payload: { changes: [] },
  });
  expect(res.statusCode, res.body).toBe(200);
  return res.json();
};

const scheduling = async () =>
  (await read({ as: OWNER, church: CHURCH })).json().modules[0];

async function buildChurchAt(trialStartDay: string) {
  await buildBillChurch({
    id: CHURCH,
    slug: SLUG,
    trialStartDay: day(trialStartDay),
  });
  await buildPerson({ key: FIN, church: CHURCH, roles: ['finance'] });
  for (let month = 1; month <= 12; month += 1) {
    await setHighestCount({
      churchId: CHURCH,
      month: day(`2027-${String(month).padStart(2, '0')}-01`),
      count: 212,
    });
  }
}

/** Paying since 2026, March's Bill issued and paid: nothing owed. */
async function buildPaying({ profile = false } = {}) {
  await buildChurchAt('2026-01-01');
  if (profile) await saveBillingProfile({ server, as: OWNER, church: CHURCH });
  await tick('2027-03-01 00:05');
  await tick('2027-03-01 00:06');
  await payUnpaidBills({ churchId: CHURCH, paidOn: day('2027-03-02') });
}

/** The 1st's issuing run of each month, from `from` to `to`. */
async function issueMonths(from: number, to: number) {
  for (let month = from; month <= to; month += 1) {
    await tick(`2027-${String(month).padStart(2, '0')}-01 00:05`);
  }
}

const charges = () => db.select().from(charge);
const freeMonths = (...months: string[]) =>
  months.map((month) => ({ month, hasBill: false }));

beforeAll(async () => {
  server = await startUserHeaderApp();
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  await truncateAll();
  await buildPrices();
  at('2027-02-01 00:00');
  await operator('setup-identity', '--environment', 'staging');
});

afterEach(() => {
  resetClock();
});

describe('granting a Courtesy before the 1st', () => {
  it('issues no Bill while it is in force, then R$ 99 on the 1st after its end', async () => {
    await buildPaying({ profile: true });
    // With a payer, March's Bill got its charge at the provider.
    expect((await charges()).length).toBeGreaterThan(0);
    at('2027-03-31 23:00');

    expect(await grant('2027-06-30')).toEqual([
      'Courtesy granted to cortesia.',
      'Church: cortesia.',
      'First free month: 2027-04.',
      'End: 2027-06-30.',
      'First Bill after it: 2027-07-01.',
    ]);
    expect(await courtesyActions()).toEqual([
      {
        kind: 'courtesy_granted',
        before: {},
        after: { until: '2027-06-30' },
        reason: COURTESY_REASON,
        churchId: CHURCH,
        churchName: 'cortesia',
      },
    ]);
    const chargesBefore = (await charges()).length;

    await issueMonths(4, 5);
    at('2027-05-10 10:00');
    expect((await getBilling()).courtesy).toEqual({
      until: '2027-06-30',
      endingNoticeSent: false,
    });
    expect(await previewNextBill()).toMatchObject({
      issuedOn: '2027-06-01',
      noBillReason: 'courtesy',
    });
    await issueMonths(6, 6);
    expect((await billedMonthsOf(CHURCH)).slice(-3)).toEqual(
      freeMonths('2027-04-01', '2027-05-01', '2027-06-01'),
    );
    expect(await charges()).toHaveLength(chargesBefore);

    await tick('2027-07-01 00:05');
    expect((await billFor(CHURCH, day('2027-07-01')))?.lines).toEqual([
      fullLine(day('2027-07-01'), day('2027-07-31'), 31),
    ]);
    expect((await getBilling()).courtesy).toBeNull();
  });

  it('sends the ending notice 30 days before its last day, once, to the Owner and Finance, by bell and email', async () => {
    await buildPaying({ profile: true });
    at('2027-03-31 23:00');
    await grant('2027-06-30');

    await tick('2027-05-30 08:00');
    expect(await queued('courtesy_ending')).toEqual([]);
    await tick('2027-05-31 08:00');
    await tick('2027-05-31 10:00');

    const notice = expect.objectContaining({
      until: '2027-06-30',
      firstBillOn: '2027-07-01',
      modules: [{ module: 'scheduling', priceReais: 99 }],
      hasBillingProfile: true,
    });
    expect(await queued('courtesy_ending')).toEqual(
      expect.arrayContaining([
        { to: OWNER, data: notice },
        { to: FIN, data: notice },
      ]),
    );
    expect(await queued('courtesy_ending')).toHaveLength(2);
    expect((await getBilling()).courtesy).toEqual({
      until: '2027-06-30',
      endingNoticeSent: true,
    });
    const sent = await courtesyEmails(server);
    expect(sent.map(({ to }) => to).sort()).toEqual([
      'cortesia-fin@modules.test',
      'cortesia-owner@modules.test',
    ]);
    for (const { subject, text } of sent) {
      expect(subject).toBe('A cortesia da igreja termina em 30/06/2027');
      expect(text).toContain(
        'A partir de 01/07/2027 as faturas voltam: Escala de voluntários, R$ 99 por mês.',
      );
      expect(text).not.toContain('Adicione os dados de cobrança.');
    }
  });

  it('sends the ending notice after an outage, the end unchanged', async () => {
    await buildPaying();
    at('2027-03-31 23:00');
    await grant('2027-06-30');
    await tick('2027-05-30 08:00');

    // Down all of Mon 31/05.
    await tick('2027-06-01 08:00');
    expect(await queued('courtesy_ending')).toHaveLength(2);
    expect(await periods()).toEqual([
      { until: '2027-06-30', noticeSent: true },
    ]);
    await tick('2027-07-01 00:05');
    expect(await billFor(CHURCH, day('2027-07-01'))).toBeDefined();
  });
});

describe('granting a Courtesy on the 1st', () => {
  it('leaves the Bill issuing already wrote owed, and frees the next month', async () => {
    await buildPaying();
    await tick('2027-04-01 00:05');
    at('2027-04-01 08:00');

    expect(await grant('2027-06-30', { confirm: false })).toEqual([
      'Preview: nothing changed. Run again with --confirm to grant it.',
      'Church: cortesia.',
      'First free month: 2027-05.',
      'End: 2027-06-30.',
      'First Bill after it: 2027-07-01.',
      'Unpaid Bill of 2027-04, R$ 99.00, stays owed: waive it separately.',
    ]);
    expect(await periods()).toEqual([]);
    expect(await courtesyActions()).toEqual([]);

    await grant('2027-06-30');
    const april = await billFor(CHURCH, day('2027-04-01'));
    expect(april).toMatchObject({
      status: 'unpaid',
      dueOn: '2027-04-10',
      totalCentavos: 9900,
    });
    await issueMonths(5, 6);
    expect((await billedMonthsOf(CHURCH)).slice(-2)).toEqual(
      freeMonths('2027-05-01', '2027-06-01'),
    );
  });

  it('says a month the server has not issued yet will still be billed, and issues it', async () => {
    await buildPaying();
    // The server is down from 00:00 to 09:00: April has no Billed-month row.
    at('2027-04-01 08:00');

    expect(await grant('2027-06-30', { confirm: false })).toContain(
      '2027-04 will still be billed.',
    );
    await grant('2027-06-30');
    await tick('2027-04-01 09:00');

    expect(await billFor(CHURCH, day('2027-04-01'))).toMatchObject({
      status: 'unpaid',
      dueOn: '2027-04-10',
      totalCentavos: 9900,
      lines: [fullLine(day('2027-04-01'), day('2027-04-30'), 30)],
    });
  });
});

describe('a Courtesy while billing is off (#1912)', () => {
  let off: UserHeaderApp;

  beforeAll(async () => {
    off = await startUserHeaderApp({ paymentProvider: null });
  });

  afterAll(async () => {
    await off.app.close();
  });

  it('names no Bill in the preview, neither after it nor of this month', async () => {
    await buildPaying();
    at('2027-04-01 08:00');
    await off.root.billingSwitch.recordStart();

    const lines = await grant('2027-06-30', { confirm: false });

    expect(lines).toEqual([
      'Preview: nothing changed. Run again with --confirm to grant it.',
      'Church: cortesia.',
      'First free month: 2027-05.',
      'End: 2027-06-30.',
      'First Bill after it: none while billing is off.',
    ]);
  });

  it('sends no ending notice, then sends it once billing is back for one still running', async () => {
    await buildPaying();
    at('2027-03-10 10:00');
    await grant('2027-06-30');
    await off.root.billingSwitch.recordStart();

    // Its day was 31/05.
    await runTimedWorkAt(off, saoPaulo('2027-05-31 09:00'));
    await runTimedWorkAt(off, saoPaulo('2027-06-09 09:00'));
    expect(await queued('courtesy_ending')).toEqual([]);

    at('2027-06-10 10:00');
    await server.root.billingSwitch.recordStart();
    await tick('2027-06-10 10:01');
    await tick('2027-06-11 09:00');

    expect((await queued('courtesy_ending')).map(({ to }) => to)).toEqual(
      expect.arrayContaining([OWNER, FIN]),
    );
    expect(await queued('courtesy_ending')).toHaveLength(2);
  });

  it('is listed by the runbook when it ended unannounced meanwhile', async () => {
    await buildPaying();
    at('2027-03-10 10:00');
    await grant('2027-06-30');
    await off.root.billingSwitch.recordStart();
    await runTimedWorkAt(off, saoPaulo('2027-07-05 09:00'));

    const { rows } = await db.execute(
      // The database's own clock isn't the test's.
      sql.raw(
        runbookQuery('Courtesies that ended unannounced').replace(
          'now()',
          "timestamptz '2027-07-05 09:00-03'",
        ),
      ),
    );

    expect(rows.map((found) => Object.values(found))).toEqual([
      ['cortesia', SLUG, '2027-06-30'],
    ]);
  });
});

it('never says the month the Church was created in will still be billed (#1912)', async () => {
  await buildBillChurch({
    id: CHURCH,
    slug: SLUG,
    trialStartDay: day('2026-01-01'),
    createdAt: toDate({ instant: saoPaulo('2027-04-01 00:00') }),
  });
  at('2027-04-05 08:00');

  const lines = await grant('2027-06-30', { confirm: false });

  expect(lines.join()).not.toContain('will still be billed');
  // As issuing decides: no Bill of April.
  await tick('2027-04-05 09:00');
  expect(await billFor(CHURCH, day('2027-04-01'))).toBeUndefined();
});

describe('a Courtesy with a Bill owed', () => {
  it('names an overdue Bill and a Lock, and changes neither', async () => {
    await buildPaying();
    await insertDueBill({
      churchId: CHURCH,
      month: day('2027-02-01'),
      dueOn: day('2027-02-10'),
    });
    const lockedSince = toDate({ instant: saoPaulo('2027-03-25 00:00') });
    await db
      .update(churchModule)
      .set({ lockedSince })
      .where(eq(churchModule.churchId, CHURCH));
    at('2027-03-29 10:00');

    const lines = await grant('2027-06-30');

    expect(lines).toContain(
      'Unpaid Bill of 2027-02, R$ 99.00, (overdue) stays owed: waive it separately.',
    );
    expect(lines).toContain(
      'Locked: scheduling. The Lock stays; locked Modules are turned off on the 1st.',
    );
    const [state] = await db
      .select({ lockedSince: churchModule.lockedSince })
      .from(churchModule)
      .where(eq(churchModule.churchId, CHURCH));
    expect(state?.lockedSince).toEqual(lockedSince);
    expect(await billFor(CHURCH, day('2027-02-01'))).toMatchObject({
      status: 'unpaid',
    });
  });
});

describe('a Courtesy granted while a Lock waits', () => {
  // Asked Sun 31/01 21:45 during the vigil, applying once the block ends at
  // 23:30; the grant is previewed at 22:00, before it applies.
  it('names the waiting Lock and what it does, and changes it not', async () => {
    await buildChurchAt('2026-01-01');
    const lockRequestedAt = toDate({ instant: saoPaulo('2027-01-31 21:45') });
    const lockLatestAt = toDate({ instant: saoPaulo('2027-01-31 23:30') });
    await db
      .update(churchModule)
      .set({ lockRequestedAt, lockLatestAt })
      .where(eq(churchModule.churchId, CHURCH));
    at('2027-01-31 22:00');

    const lines = await grant('2027-06-30', { confirm: false });

    expect(lines).toContain(
      'A Lock waits: scheduling. It still applies: the Lock stays, and locked Modules are turned off on the 1st.',
    );
    expect(lines.filter((line) => line.startsWith('Locked:'))).toEqual([]);
    const [state] = await db
      .select({
        lockRequestedAt: churchModule.lockRequestedAt,
        lockLatestAt: churchModule.lockLatestAt,
      })
      .from(churchModule)
      .where(eq(churchModule.churchId, CHURCH));
    expect(state).toEqual({ lockRequestedAt, lockLatestAt });
  });
});

describe('the 1st of a free month', () => {
  it('settles it with no price in effect', async () => {
    await buildPaying();
    at('2027-03-31 23:00');
    await grant('2027-06-30');
    await dropPrice({ memberRange: 2 });

    await tick('2027-04-01 00:05');
    expect(await billedMonthsOf(CHURCH)).toContainEqual({
      month: '2027-04-01',
      hasBill: false,
    });
  });

  it('still turns a locked Module off automatically', async () => {
    await buildPaying();
    await insertDueBill({
      churchId: CHURCH,
      month: day('2027-02-01'),
      dueOn: day('2027-02-10'),
    });
    await db
      .update(churchModule)
      .set({ lockedSince: toDate({ instant: saoPaulo('2027-03-25 00:00') }) })
      .where(eq(churchModule.churchId, CHURCH));
    at('2027-03-29 10:00');
    await grant('2027-06-30');

    await tick('2027-04-01 00:05');
    expect(await billedMonthsOf(CHURCH)).toContainEqual({
      month: '2027-04-01',
      hasBill: false,
    });
    const [state] = await db
      .select({ offKind: churchModule.offKind })
      .from(churchModule)
      .where(eq(churchModule.churchId, CHURCH));
    expect(state?.offKind).toBe('automatic');
  });
});

describe('a Courtesy during a Trial', () => {
  it('sends no Trial-ending notice and bills nothing until the 1st after it', async () => {
    // Trial 20/03 to 18/04: costs money from 19/04.
    await buildChurchAt('2027-03-20');
    await tick('2027-03-20 10:00');
    at('2027-03-31 23:00');
    const trial = { module: 'scheduling', lastDay: '2027-04-18' };
    expect((await previewNextBill()).runningTrials).toEqual([trial]);
    await grant('2027-06-30');
    // The Courtesy is what makes it free from here on.
    expect((await previewNextBill()).runningTrials).toEqual([]);

    await tick('2027-04-11 09:00');
    await tick('2027-04-17 09:00');
    expect(await queued('trial_ending')).toEqual([]);

    await issueMonths(4, 7);
    expect((await billsOf(CHURCH)).map(({ month }) => month)).not.toContain(
      '2027-05-01',
    );
    expect((await billFor(CHURCH, day('2027-07-01')))?.lines).toEqual([
      fullLine(day('2027-07-01'), day('2027-07-31'), 31),
    ]);
  });

  it('sends a skipped Trial notice once the Courtesy ends before the Trial does', async () => {
    // Trial 04/05 to 02/06: costs money from 03/06, first charged on July's Bill.
    await buildChurchAt('2027-05-04');
    at('2027-05-04 10:00');
    await grant('2027-08-31');
    // 7 days before the last day: July is free, so nothing is said.
    await tick('2027-05-26 09:00');
    expect(await queued('trial_ending')).toEqual([]);

    at('2027-05-26 10:00');
    await end('2027-06-25');
    // 1 day before the last day: July gets a Bill now.
    await tick('2027-06-01 09:00');
    expect(await queued('trial_ending')).not.toEqual([]);
  });
});

describe('days before a Courtesy that were never billed', () => {
  it('stay unbilled: the first free month would have charged them', async () => {
    // Trial 06/03 to 04/04: costs money from 05/04, after April's Bill.
    await buildChurchAt('2027-03-06');
    await tick('2027-03-06 10:00');
    await tick('2027-04-01 00:05');
    at('2027-04-15 10:00');

    expect(await grant('2027-06-30')).toContain('First free month: 2027-05.');
    await issueMonths(5, 7);

    const months = (await billsOf(CHURCH)).map(({ month }) => month);
    expect(months).not.toContain('2027-05-01');
    expect((await billFor(CHURCH, day('2027-07-01')))?.lines).toEqual([
      fullLine(day('2027-07-01'), day('2027-07-31'), 31),
    ]);
  });
});

describe("a Courtesy's end", () => {
  it('frees a month it is in force at the start of, ending mid-month', async () => {
    await buildPaying();
    at('2027-03-31 23:00');
    await grant('2027-05-15');
    await tick('2027-04-15 08:00');
    expect(await queued('courtesy_ending')).toHaveLength(2);

    await issueMonths(4, 6);
    expect((await billedMonthsOf(CHURCH)).slice(-3)).toEqual([
      ...freeMonths('2027-04-01', '2027-05-01'),
      { month: '2027-06-01', hasBill: true },
    ]);
    expect((await billFor(CHURCH, day('2027-06-01')))?.lines).toEqual([
      fullLine(day('2027-06-01'), day('2027-06-30'), 30),
    ]);
  });

  it('frees the month of a last day on the 1st', async () => {
    await buildPaying();
    at('2027-03-31 23:00');
    await grant('2027-06-01');
    await issueMonths(4, 7);
    expect((await billedMonthsOf(CHURCH)).slice(-4)).toEqual([
      ...freeMonths('2027-04-01', '2027-05-01', '2027-06-01'),
      { month: '2027-07-01', hasBill: true },
    ]);
  });

  it('refuses an end under 30 days ahead and writes nothing', async () => {
    await buildPaying();
    at('2027-05-10 10:00');
    await expect(grant('2027-05-31')).rejects.toThrow(
      'Earliest end: 2027-06-09',
    );
    expect(await periods()).toEqual([]);
    expect(await courtesyActions()).toEqual([]);
  });

  // Started Mon 01/03 10:00, after the month's first instant: 31/03 would
  // hold no 1st at 00:00, so the earliest end is the next 1st.
  it('granted on Mon 01/03 at 10:00: refuses ending on 31/03, accepts 01/04', async () => {
    await buildPaying();
    at('2027-03-01 10:00');
    await expect(grant('2027-03-31')).rejects.toThrow(
      'Earliest end: 2027-04-01',
    );
    expect(await periods()).toEqual([]);
    expect(await courtesyActions()).toEqual([]);

    await grant('2027-04-01');
    expect(await periods()).toEqual([
      { until: '2027-04-01', noticeSent: false },
    ]);
  });

  it('granted open-ended on Mon 01/03 at 10:00 and ended that day with no day: ends 01/04', async () => {
    await buildPaying();
    at('2027-03-01 10:00');
    await grant();

    expect(await end()).toContain(
      'Courtesy of cortesia now ends on 2027-04-01.',
    );
    expect(await periods()).toEqual([
      { until: '2027-04-01', noticeSent: false },
    ]);
  });

  it('running since February and ended on Mon 01/03 with no day: still ends 31/03', async () => {
    await buildChurchAt('2026-01-01');
    at('2027-02-10 10:00');
    await grant();
    at('2027-03-01 10:00');

    expect(await end()).toContain(
      'Courtesy of cortesia now ends on 2027-03-31.',
    );
    expect(await periods()).toEqual([
      { until: '2027-03-31', noticeSent: false },
    ]);
  });

  it('ends at the earliest end with no day, and sends the ending notice that day', async () => {
    await buildPaying();
    at('2027-04-20 10:00');
    await grant('2027-08-31');
    at('2027-05-10 10:00');

    expect(await end()).toContain(
      'Courtesy of cortesia now ends on 2027-06-09.',
    );
    expect((await courtesyActions()).at(-1)).toMatchObject({
      kind: 'courtesy_ended',
      before: { until: '2027-08-31' },
      after: { until: '2027-06-09' },
    });
    await tick('2027-05-10 11:00');
    expect(await queued('courtesy_ending')).toHaveLength(2);

    await issueMonths(6, 7);
    expect((await billedMonthsOf(CHURCH)).slice(-2)).toEqual([
      ...freeMonths('2027-06-01'),
      { month: '2027-07-01', hasBill: true },
    ]);
  });

  it('ended with no day on Tue 20/07: ends Thu 19/08, notice that day, August free, the first Bill on 01/09', async () => {
    await buildPaying();
    at('2027-06-15 10:00');
    await grant('2027-08-31');
    await issueMonths(7, 7);
    at('2027-07-20 10:00');

    expect(await end()).toContain(
      'Courtesy of cortesia now ends on 2027-08-19.',
    );
    await tick('2027-07-20 11:00');
    expect(
      (await queued('courtesy_ending')).map(({ data }) => ({
        until: data.until,
        firstBillOn: data.firstBillOn,
      })),
    ).toEqual([
      { until: '2027-08-19', firstBillOn: '2027-09-01' },
      { until: '2027-08-19', firstBillOn: '2027-09-01' },
    ]);

    await issueMonths(8, 9);
    expect((await billedMonthsOf(CHURCH)).slice(-3)).toEqual([
      ...freeMonths('2027-07-01', '2027-08-01'),
      { month: '2027-09-01', hasBill: true },
    ]);
    expect(await billFor(CHURCH, day('2027-09-01'))).toMatchObject({
      totalCentavos: 9900,
    });
  });

  it('refuses ending later than the end', async () => {
    await buildPaying();
    at('2027-04-20 10:00');
    await grant('2027-08-31');
    await expect(end('2027-09-30')).rejects.toThrow(
      'Use grant-courtesy to extend.',
    );
    expect(await periods()).toEqual([
      { until: '2027-08-31', noticeSent: false },
    ]);
  });

  it('says so and changes nothing when none is in force', async () => {
    await buildPaying();
    at('2027-09-05 10:00');
    expect(await end()).toEqual(['No Courtesy in force. Nothing changed.']);
    expect(await courtesyActions()).toEqual([]);
  });
});

describe('a Courtesy changed again', () => {
  it('extended after its notice: one record, the notice cleared and sent again for the new end', async () => {
    await buildPaying();
    at('2027-03-01 10:00');
    await grant('2027-05-15');
    await tick('2027-04-15 08:00');
    expect((await getBilling()).courtesy.endingNoticeSent).toBe(true);

    at('2027-04-20 10:00');
    await grant('2027-08-31');
    expect((await courtesyActions()).at(-1)).toMatchObject({
      kind: 'courtesy_granted',
      before: { until: '2027-05-15' },
      after: { until: '2027-08-31' },
    });
    expect(await courtesyActions()).toHaveLength(2);
    expect((await getBilling()).courtesy).toEqual({
      until: '2027-08-31',
      endingNoticeSent: false,
    });

    await tick('2027-08-01 08:00');
    expect(await queued('courtesy_ending')).toHaveLength(4);
    await tick('2027-09-01 00:05');
    expect(await billFor(CHURCH, day('2027-09-01'))).toBeDefined();
    expect(await courtesyActions()).toHaveLength(2);
  });

  it('run twice: says it is already so, with still one record', async () => {
    await buildPaying();
    at('2027-03-31 23:00');
    await grant('2027-06-30');
    expect(await grant('2027-06-30')).toEqual([
      'Courtesy already in force until 2027-06-30. Nothing changed.',
    ]);
    expect(await courtesyActions()).toHaveLength(1);
  });

  it('granted again after one ended: a new open-ended period', async () => {
    await buildPaying();
    at('2027-03-31 23:00');
    await grant('2027-06-30');
    at('2027-10-10 10:00');
    expect(await grant()).toContain('End: none (open-ended).');
    expect(await periods()).toEqual([
      { until: '2027-06-30', noticeSent: false },
      { until: null, noticeSent: false },
    ]);
    expect(await courtesyActions()).toHaveLength(2);
  });

  it.each([
    ['missing', []],
    ['blank', ['--reason', '   ']],
  ])('changes nothing with a %s --reason', async (_case, reason) => {
    await buildPaying();
    at('2027-03-31 23:00');
    await expect(
      operator(
        'grant-courtesy',
        ...target,
        '--until',
        '2027-06-30',
        ...reason,
        '--confirm',
      ),
    ).rejects.toThrow('Missing required input: --reason');
    expect(await periods()).toEqual([]);
    expect(await courtesyActions()).toEqual([]);
  });
});

describe('the arguments of the Courtesy commands', () => {
  it.each([
    [
      '--until with no day',
      'grant-courtesy',
      ['--until'],
      '--until needs a day',
    ],
    [
      '--until followed by another flag',
      'grant-courtesy',
      // Not --confirm: the run already gives it, and a repeat is refused first.
      ['--until', '--on', '2027-06-30'],
      '--until needs a day',
    ],
    ['--on with no day', 'end-courtesy', ['--on'], '--on needs a day'],
    [
      '--on on grant-courtesy',
      'grant-courtesy',
      ['--on', '2027-06-30'],
      '--on is not a flag of this command.',
    ],
    [
      '--until on end-courtesy',
      'end-courtesy',
      ['--until', '2027-06-30'],
      '--until is not a flag of this command.',
    ],
    [
      'a misspelled flag',
      'grant-courtesy',
      ['--untill', '2027-06-30'],
      '--untill is not a flag of this command.',
    ],
    [
      '--until given twice',
      'grant-courtesy',
      ['--until', '2027-06-30', '--until', '2027-07-31'],
      '--until is given twice.',
    ],
    [
      '--confirm given twice',
      'grant-courtesy',
      ['--confirm'],
      '--confirm is given twice.',
    ],
    [
      'a day without its flag',
      'grant-courtesy',
      ['2027-06-30'],
      'A value without its flag',
    ],
  ])('refuse %s and write nothing', async (_case, command, flags, error) => {
    await buildPaying();
    at('2027-04-20 10:00');
    if (command === 'end-courtesy') await grant('2027-08-31');
    const before = {
      periods: await periods(),
      actions: await courtesyActions(),
    };

    await expect(
      operator(
        command,
        ...target,
        '--reason',
        COURTESY_REASON,
        '--confirm',
        ...flags,
      ),
    ).rejects.toThrow(error);
    expect(await periods()).toEqual(before.periods);
    expect(await courtesyActions()).toEqual(before.actions);
  });
});

describe('a Church name with control characters', () => {
  it('prints in the preview and the answer without them', async () => {
    await buildPaying();
    await db
      .update(organization)
      .set({ name: 'Igreja\nNova\u001b[31m' })
      .where(eq(organization.id, CHURCH));
    at('2027-04-20 10:00');

    expect(await grant('2027-08-31', { confirm: false })).toContain(
      'Church: Igreja Nova [31m.',
    );
    const done = await grant('2027-08-31');
    expect(done.slice(0, 2)).toEqual([
      'Courtesy granted to Igreja Nova [31m.',
      'Church: Igreja Nova [31m.',
    ]);
    expect(done.filter((line) => /\p{Cc}/u.test(line))).toEqual([]);
  });
});

describe('a reason with spaces and "--" inside', () => {
  it('is taken whole', async () => {
    await buildPaying();
    at('2027-03-31 23:00');
    const reason = 'Test: pilot -- agreed --until further notice';

    await operator(
      'grant-courtesy',
      ...target,
      '--reason',
      reason,
      '--confirm',
    );

    expect(await courtesyActions()).toEqual([
      expect.objectContaining({ reason }),
    ]);
  });
});

describe('a Courtesy asked for the end it already has', () => {
  beforeEach(async () => {
    await buildPaying();
    at('2027-03-31 23:00');
    await grant('2027-06-30');
  });

  it('granted again with the same end inside 30 days: unchanged, not too soon', async () => {
    at('2027-06-10 10:00');
    expect(await grant('2027-06-30')).toEqual([
      'Courtesy already in force until 2027-06-30. Nothing changed.',
    ]);
    expect(await courtesyActions()).toHaveLength(1);
  });

  it('ended on the end it has: unchanged', async () => {
    at('2027-04-20 10:00');
    expect(await end('2027-06-30')).toEqual([
      'Courtesy already in force until 2027-06-30. Nothing changed.',
    ]);
    expect(await courtesyActions()).toHaveLength(1);
  });

  it('ended with no day when it already ends before the earliest end: unchanged', async () => {
    at('2027-06-10 10:00');
    expect(await end()).toEqual([
      'Courtesy already in force until 2027-06-30. Nothing changed.',
    ]);
    expect(await periods()).toEqual([
      { until: '2027-06-30', noticeSent: false },
    ]);
    expect(await courtesyActions()).toHaveLength(1);
  });
});

describe('a paid Module first turned on during a Courtesy (P2)', () => {
  it('starts no Trial and costs money from the turn-on day, free until the end', async () => {
    await buildPaying();
    await neverTurnedOn(CHURCH);
    at('2027-04-20 10:00');
    await grant('2027-06-30');

    at('2027-05-10 10:00');
    expect(await scheduling()).toMatchObject({
      isOn: false,
      free: { lastDay: '2027-06-30' },
    });
    const res = await turn({ as: OWNER, church: CHURCH, isOn: true });
    expect(res.statusCode, res.body).toBe(200);
    expect(await scheduling()).toMatchObject({
      isOn: true,
      trial: { lastDay: '2027-05-09' },
      chargeableFrom: '2027-05-10',
    });
    const trials = await db
      .select()
      .from(moduleTrial)
      .where(eq(moduleTrial.churchId, CHURCH));
    expect(trials).toHaveLength(1);

    await tick('2027-05-10 11:00');
    await tick('2027-06-01 00:05');
    expect(await queued('trial_ending')).toEqual([]);
    await tick('2027-07-01 00:05');
    expect((await billFor(CHURCH, day('2027-07-01')))?.lines).toEqual([
      fullLine(day('2027-07-01'), day('2027-07-31'), 31),
    ]);
  });

  it('turned on Thu 20/05 after the end: a Trial as without one, no line in June, R$ 138,60 in July', async () => {
    // 99 × 12 / 30 = 39,60 for 19/06–30/06 after the Trial; + 99,00 for July.
    await buildPaying();
    await neverTurnedOn(CHURCH);
    at('2027-04-10 10:00');
    await grant('2027-05-15');
    await issueMonths(4, 5);

    at('2027-05-20 10:00');
    const res = await turn({ as: OWNER, church: CHURCH, isOn: true });
    expect(res.statusCode, res.body).toBe(200);
    expect(await scheduling()).toMatchObject({ isOn: true, free: null });

    await issueMonths(6, 7);
    expect((await billFor(CHURCH, day('2027-06-01')))?.lines ?? []).toEqual([]);
    expect(await billFor(CHURCH, day('2027-07-01'))).toMatchObject({
      totalCentavos: 13860,
    });
  });

  it('starts no Trial when turned on again after the Courtesy', async () => {
    await buildPaying();
    await neverTurnedOn(CHURCH);
    at('2027-04-20 10:00');
    await grant('2027-06-30');
    at('2027-05-10 10:00');
    await turn({ as: OWNER, church: CHURCH, isOn: true });
    at('2027-05-15 10:00');
    await turn({ as: OWNER, church: CHURCH, isOn: false });
    await issueMonths(6, 8);
    at('2027-08-10 10:00');
    const res = await turn({ as: OWNER, church: CHURCH, isOn: true });
    expect(res.statusCode, res.body).toBe(200);

    await tick('2027-09-01 00:05');
    // 99 × 22/31 for 10/08 to 31/08, then September.
    expect((await billFor(CHURCH, day('2027-09-01')))?.totalCentavos).toBe(
      7026 + 9900,
    );
  });
});

describe('Módulos after a Courtesy that ended mid-month (#1919)', () => {
  /** Granted Sat 10/04 to Sat 15/05: May's 1st gets no Bill, June's does. */
  async function endedMidMay() {
    await buildPaying();
    await issueMonths(4, 4);
    await payUnpaidBills({ churchId: CHURCH, paidOn: day('2027-04-02') });
    at('2027-04-10 10:00');
    await grant('2027-05-15');
  }

  it('a Module turned off is free to the end of the month, then costs money again', async () => {
    await endedMidMay();
    await issueMonths(5, 5);
    at('2027-05-15 23:59');
    expect((await scheduling()).free).toEqual({ lastDay: '2027-05-15' });

    at('2027-05-20 10:00');
    expect((await scheduling()).free).toEqual({ lastDay: '2027-05-31' });
    const res = await turn({ as: OWNER, church: CHURCH, isOn: false });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().modules[0]).toMatchObject({
      isOn: true,
      free: { lastDay: '2027-05-31' },
    });
    expect((await getBilling()).courtesy).toBeNull();

    at('2027-06-01 00:00');
    expect((await scheduling()).free).toBeNull();
  });

  it('a Module turned on again is free to the end of the month, with no pro-rated line for it in June', async () => {
    await endedMidMay();
    at('2027-04-12 10:00');
    await turn({ as: OWNER, church: CHURCH, isOn: false });
    await tick('2027-05-01 00:05');

    at('2027-05-20 10:00');
    expect(await scheduling()).toMatchObject({
      isOn: false,
      free: { lastDay: '2027-05-31' },
    });
    const res = await turn({ as: OWNER, church: CHURCH, isOn: true });
    expect(res.statusCode, res.body).toBe(200);

    await issueMonths(6, 6);
    expect((await billFor(CHURCH, day('2027-06-01')))?.lines).toEqual([
      fullLine(day('2027-06-01'), day('2027-06-30'), 30),
    ]);
  });

  it('keeps the words about money in a month whose Bill came before the Courtesy, even once it ended', async () => {
    await buildPaying();
    await issueMonths(4, 5);
    await payUnpaidBills({ churchId: CHURCH, paidOn: day('2027-05-02') });
    // Shorter than the command allows, so it ends in the month it started.
    await db.insert(courtesyPeriod).values({
      churchId: CHURCH,
      startedAt: toDate({ instant: saoPaulo('2027-05-05 10:00') }),
      until: new Date('2027-05-15'),
    });

    at('2027-05-20 10:00');
    expect(await billFor(CHURCH, day('2027-05-01'))).toBeDefined();
    expect((await scheduling()).free).toBeNull();
  });
});

describe('turning a paid Module on during a Courtesy, refused as without one', () => {
  it('refuses it while new Terms in effect are not accepted (TERMS_NOT_ACCEPTED)', async () => {
    await buildPaying();
    await neverTurnedOn(CHURCH);
    at('2027-04-20 10:00');
    await grant('2027-06-30');
    await operator(
      'announce-terms',
      '--environment',
      'staging',
      '--version',
      '2',
      '--effective-from',
      saoPaulo('2027-05-25 00:00'),
      '--reason',
      COURTESY_REASON,
    );

    at('2027-06-01 10:00');
    const res = await turn({ as: OWNER, church: CHURCH, isOn: true });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: 'TERMS_NOT_ACCEPTED' });
    expect(await scheduling()).toMatchObject({ isOn: false, trial: null });
  });

  it.each([
    [OWNER, 'BILL_OVERDUE'],
    [ADMIN, 'MODULE_TURN_ON_BLOCKED'],
  ])('refuses %s with %s while a Bill is overdue', async (as, error) => {
    await buildPaying();
    await neverTurnedOn(CHURCH);
    await insertDueBill({
      churchId: CHURCH,
      month: day('2027-02-01'),
      dueOn: day('2027-02-10'),
    });
    at('2027-04-20 10:00');
    await grant('2027-06-30');

    const res = await turn({ as, church: CHURCH, isOn: true });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error });
    expect(await scheduling()).toMatchObject({ isOn: false, trial: null });
  });
});

describe('a Church deleted whole with a Courtesy', () => {
  it('takes its periods along and keeps its Operator Actions with its ID and name', async () => {
    await buildChurchAt('2027-04-01');
    at('2027-04-20 10:00');
    await grant('2027-06-30');
    const unitOfWork = new DrizzleUnitOfWork({ db });

    await unitOfWork.run(async (tx) => {
      await server.root.churchDeletionBilling.beforeChurchDeleted({
        churchId: ChurchId.from(CHURCH),
        tx,
      });
      await getClient({ db, tx })
        .delete(organization)
        .where(eq(organization.id, CHURCH));
    });

    expect(await periods()).toEqual([]);
    expect(await courtesyActions()).toEqual([
      expect.objectContaining({ churchId: CHURCH, churchName: 'cortesia' }),
    ]);
  });
});

it('keeps an Admin who is not Finance away from the Courtesy', async () => {
  await buildPaying();
  at('2027-03-31 23:00');
  await grant('2027-06-30');
  const res = await server.call({
    as: ADMIN,
    church: CHURCH,
    method: 'GET',
    path: '/billing',
  });
  expect(res.statusCode).toBe(403);
});
