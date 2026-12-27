import { bill, outboxMessage, runtimeConfiguration } from '@church/db';
import { parseCalendarDay, resetClock, setTestClock } from '@lunalabs/time';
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
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import { setGracePeriod } from '@/tests/test-support/billing-lock';
import { runbookQuery } from '@/tests/test-support/billing-switch-runbook';
import {
  buildBillChurch,
  buildPrices,
  payUnpaidBills,
  runTimedWorkAt,
  saoPaulo,
  setHighestCount,
} from '@/tests/test-support/bills';
import { moduleCalls, stateOf } from '@/tests/test-support/church-modules';
import { insertDueBill } from '@/tests/test-support/overdue-bills';
import {
  buildTestFake,
  saveBillingProfile,
} from '@/tests/test-support/payments';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

// #1912, 2027 in São Paulo, a Grace Period of 15 days. Billing goes off on
// Tue 26/01 at 10:00 and comes back on Wed 03/02 at 10:00, so every late
// Church's Grace Period starts again on 03/02: late from Sat 06/02 (two
// business days, 04 and 05/02), the reminder on 10/02, the last notice on
// 15/02 and the Lock on Thu 18/02.

const LOCKED = 'd1000001-1912-4111-8111-111111111111';
const LATE_BEFORE = 'd1000002-1912-4222-8222-222222222222';
const LATE_DURING = 'd1000003-1912-4333-8333-333333333333';
const NEVER_LATE = 'd1000004-1912-4444-8444-444444444444';
const CHURCHES = [
  { id: LOCKED, slug: 'switch-locked' },
  { id: LATE_BEFORE, slug: 'switch-before' },
  { id: LATE_DURING, slug: 'switch-during' },
  { id: NEVER_LATE, slug: 'switch-never' },
];
const NONE_LOCKED = {
  [LOCKED]: false,
  [LATE_BEFORE]: false,
  [LATE_DURING]: false,
  [NEVER_LATE]: false,
};

const day = (value: string) => parseCalendarDay({ value });
const at = (wallClock: string) =>
  setTestClock({ instant: saoPaulo(wallClock) });

let on: UserHeaderApp;
let off: UserHeaderApp;

/** Every job of the server once, then its outbox, as the running server does. */
async function tick(server: UserHeaderApp, ...wallClocks: string[]) {
  for (const wallClock of wallClocks) {
    await runTimedWorkAt(server, saoPaulo(wallClock));
    await server.root.outboxDrainer.drainOnce({ limit: 200 });
  }
}

/** The server starts with its BILLING_PROVIDER, before its first job runs. */
async function start(server: UserHeaderApp, wallClock: string) {
  at(wallClock);
  await server.root.billingSwitch.recordStart();
}

async function lockedNow() {
  const states = await Promise.all(
    CHURCHES.map(async ({ id }) => [
      id,
      (await stateOf(id))?.lockedSince !== null,
    ]),
  );
  return Object.fromEntries(states);
}

/** The stages of the late notices queued so far to a Church's Owner, oldest first. */
async function noticesOf(slug: string) {
  // The row's own clock is the database's, not the test's: only its order counts.
  const rows = await db
    .select({ payload: outboxMessage.payload })
    .from(outboxMessage)
    .where(
      sql`${outboxMessage.payload}->>'kind' = 'bill_overdue' and ${outboxMessage.payload}->'to'->>'userId' = ${`${slug}-owner`}`,
    )
    .orderBy(outboxMessage.createdAt, outboxMessage.id);
  return rows.map(
    ({ payload }) => (payload as { data: { stage: string } }).data.stage,
  );
}

const allNotices = () =>
  Promise.all(CHURCHES.map(({ slug }) => noticesOf(slug)));

const standingOf = async (server: UserHeaderApp, church: string) => {
  const slug = CHURCHES.find(({ id }) => id === church)?.slug;
  const res = await server.call({
    as: `${slug}-owner`,
    church,
    method: 'GET',
    path: '/billing/standing',
  });
  expect(res.statusCode, res.body).toBe(200);
  return res.json();
};

const switchStored = async () => {
  const [row] = await db
    .select({ value: runtimeConfiguration.value })
    .from(runtimeConfiguration)
    .where(eq(runtimeConfiguration.code, 'billing_switch'));
  return row?.value;
};

beforeAll(async () => {
  on = await startUserHeaderApp({ paymentProvider: buildTestFake() });
  // BILLING_PROVIDER=off: no payment provider.
  off = await startUserHeaderApp({ paymentProvider: null });
});

afterAll(async () => {
  await on.app.close();
  await off.app.close();
});

beforeEach(async () => {
  await truncateAll();
  await buildPrices();
  await setGracePeriod(15);
});

afterEach(() => {
  resetClock();
});

/** January due Sun 10/01, unpaid since: last notice Fri 22/01, locked Mon 25/01. */
async function buildLocked() {
  await buildBillChurch({
    id: LOCKED,
    slug: 'switch-locked',
    trialStartDay: day('2026-01-01'),
  });
  for (const month of ['2026-12-01', '2027-01-01', '2027-02-01']) {
    await setHighestCount({ churchId: LOCKED, month: day(month), count: 212 });
  }
  await tick(
    on,
    '2027-01-01 00:05',
    '2027-01-14 09:00',
    '2027-01-17 09:00',
    '2027-01-22 09:00',
    '2027-01-24 09:00',
    '2027-01-25 00:00',
  );
}

describe('billing switched off while Churches owe, and on again (#1912)', () => {
  it('opens every Lock, warns and locks nobody while off, then gives each late Church the full Grace Period', async () => {
    await start(on, '2027-01-01 00:00');
    for (const { id, slug } of CHURCHES.slice(1)) {
      // Created inside January: no Bill of their own before February's.
      await buildBillChurch({
        id,
        slug,
        trialStartDay: day('2026-01-01'),
        createdAt: new Date('2027-01-01T04:00:00.000Z'),
      });
      await setHighestCount({
        churchId: id,
        month: day('2027-01-01'),
        count: 212,
      });
    }
    // Due Tue 12/01: its last notice, on 24/01, names the Lock of Wed 27/01.
    await insertDueBill({
      churchId: LATE_BEFORE,
      month: '2026-12-01',
      dueOn: '2027-01-12',
    });
    // Due Mon 25/01: late from Thu 28/01, while billing is off.
    await insertDueBill({
      churchId: LATE_DURING,
      month: '2026-12-01',
      dueOn: '2027-01-25',
    });
    await buildLocked();
    expect(await lockedNow()).toEqual({ ...NONE_LOCKED, [LOCKED]: true });
    const warnedBefore = await allNotices();
    expect(warnedBefore).toEqual([
      ['first', 'reminder', 'last'],
      ['first', 'reminder', 'last'],
      [],
      [],
    ]);

    await start(off, '2027-01-26 10:00');
    expect(await lockedNow()).toEqual(NONE_LOCKED);
    await tick(off, '2027-01-26 10:01', '2027-01-27 09:00', '2027-01-28 09:00');
    // Restarted while off: nothing changes.
    await start(off, '2027-01-29 10:00');
    await tick(off, '2027-02-01 00:05', '2027-02-02 09:00');
    expect(await lockedNow()).toEqual(NONE_LOCKED);
    for (const { id } of CHURCHES) {
      expect(await standingOf(off, id)).toEqual({
        overdueBills: [],
        nothingToLock: false,
        lockedModulesOffOn: null,
      });
    }
    expect(await allNotices()).toEqual(warnedBefore);
    // The debts stay as they are.
    const unpaid = await db
      .select()
      .from(bill)
      .where(eq(bill.status, 'unpaid'));
    expect(unpaid.map(({ churchId }) => churchId).toSorted()).toEqual([
      LOCKED,
      LATE_BEFORE,
      LATE_DURING,
    ]);

    await start(on, '2027-02-03 10:00');
    await tick(on, '2027-02-03 10:01');
    // February's Bill, issued now, is paid by the Church that was never late.
    await payUnpaidBills({ churchId: NEVER_LATE, paidOn: day('2027-02-04') });
    // Restarted while on: the moment stays 03/02.
    await start(on, '2027-02-05 10:00');
    await tick(on, '2027-02-05 10:01');
    for (const { id } of CHURCHES) {
      expect((await standingOf(on, id)).overdueBills).toEqual([]);
    }
    expect(await allNotices()).toEqual(warnedBefore);

    await tick(on, '2027-02-06 09:00');
    for (const church of [LOCKED, LATE_BEFORE, LATE_DURING]) {
      expect((await standingOf(on, church)).overdueBills).toEqual([
        expect.objectContaining({
          daysLate: 3,
          firstNoticeOn: '2027-02-06',
          reminderOn: '2027-02-10',
          lastNoticeOn: '2027-02-15',
          lockOn: '2027-02-18',
        }),
      ]);
    }
    await tick(on, '2027-02-10 09:00', '2027-02-15 09:00', '2027-02-17 23:59');
    expect(await lockedNow()).toEqual(NONE_LOCKED);
    // February's own first notice, late from 13/02, went with the tick of 15/02.
    const again = ['first', 'first', 'last', 'reminder'];
    const warned = (await allNotices()).map((stages, index) =>
      stages.slice(warnedBefore[index]?.length).toSorted(),
    );
    expect(warned).toEqual([again, again, again, []]);

    await tick(on, '2027-02-18 00:00');
    expect(await lockedNow()).toEqual({
      [LOCKED]: true,
      [LATE_BEFORE]: true,
      [LATE_DURING]: true,
      [NEVER_LATE]: false,
    });
  });

  it('knows the moment it came back after a time down and any number of restarts', async () => {
    await start(on, '2027-01-02 10:00');
    // Never off: nothing is kept, and no Grace Period moves.
    expect(await switchStored()).toBeUndefined();

    await start(off, '2027-01-26 10:00');
    await start(off, '2027-01-27 10:00');
    expect(await switchStored()).toBe('off');

    // Down from 28/01; the first start with a provider is the moment.
    await start(on, '2027-02-03 10:00');
    await start(on, '2027-02-04 10:00');
    expect(await switchStored()).toEqual({
      onSince: '2027-02-03T13:00:00.000Z',
    });

    await start(off, '2027-02-10 10:00');
    await start(on, '2027-02-11 10:00');
    expect(await switchStored()).toEqual({
      onSince: '2027-02-11T13:00:00.000Z',
    });
  });
});

describe('while billing is off (#1912)', () => {
  const { turn, cancel } = moduleCalls(() => off);
  const OWNER = 'switch-locked-owner';

  it('lets a Church that owes turn its Module on', async () => {
    await buildLocked();
    await tick(on, '2027-02-01 00:00', '2027-02-01 00:02');
    expect((await stateOf(LOCKED))?.isOn).toBe(false);
    await start(off, '2027-02-02 10:00');

    const res = await turn({ as: OWNER, church: LOCKED, isOn: true });

    expect(res.statusCode, res.body).toBe(200);
    expect((await stateOf(LOCKED))?.isOn).toBe(true);
  });

  it('drops a waiting Lock and a waiting automatic turn-off, at the start and again from its job', async () => {
    await buildLocked();
    const waiting = () =>
      db.execute(sql`update church_module set locked_since = null,
        lock_requested_at = '2027-02-01T02:45:00Z', lock_latest_at = '2027-02-01T03:00:00Z',
        off_requested_at = '2027-02-01T03:00:00Z', off_applies_not_before = '2027-02-01T03:00:00Z',
        off_latest_at = '2027-02-01T03:00:00Z', off_kind = 'automatic'
        where church_id = ${LOCKED}`);
    const untouched = {
      isOn: true,
      lockedSince: null,
      lockRequestedAt: null,
      offRequestedAt: null,
    };
    await waiting();
    await start(off, '2027-02-01 10:00');
    expect(await stateOf(LOCKED)).toMatchObject(untouched);

    // As if the start had failed for it: both are past their latest time, and
    // the server's own jobs still turn nothing off.
    await waiting();
    await tick(off, '2027-02-01 10:01');
    expect(await stateOf(LOCKED)).toMatchObject(untouched);
    await waiting();
    await tick(off, '2027-02-01 10:03');
    expect(await stateOf(LOCKED)).toMatchObject(untouched);
  });

  it('keeps a turn-off a person asked for, free to cancel once no Lock holds it', async () => {
    await buildLocked();
    at('2027-01-26 09:00');
    const asked = await turn({ as: OWNER, church: LOCKED, isOn: false });
    expect(asked.statusCode, asked.body).toBe(200);
    // Due on 01/02, no job yet: the Lock would hold it (#1918).
    await start(off, '2027-02-01 00:00');
    expect(await stateOf(LOCKED)).toMatchObject({
      lockedSince: null,
      offKind: 'requested',
    });
    expect((await stateOf(LOCKED))?.offRequestedAt).not.toBeNull();

    const cancelled = await cancel({ as: OWNER, church: LOCKED });

    expect(cancelled.statusCode, cancelled.body).toBe(204);
    expect(await stateOf(LOCKED)).toMatchObject({
      isOn: true,
      offRequestedAt: null,
    });
  });

  it('applies the turn-off a person asked for on its day', async () => {
    await buildLocked();
    at('2027-01-26 09:00');
    await turn({ as: OWNER, church: LOCKED, isOn: false });
    await start(off, '2027-01-26 10:00');

    await tick(off, '2027-02-01 00:00');

    expect((await stateOf(LOCKED))?.isOn).toBe(false);
  });

  it('delivers no late notice that was still queued', async () => {
    await buildBillChurch({
      id: LOCKED,
      slug: 'switch-locked',
      trialStartDay: day('2026-01-01'),
    });
    await insertDueBill({
      churchId: LOCKED,
      month: '2026-12-01',
      dueOn: '2027-01-10',
    });
    // With a Billing Profile, so its email gets the notice too.
    at('2027-01-13 09:00');
    await saveBillingProfile({ server: on, as: OWNER, church: LOCKED });
    await runTimedWorkAt(on, saoPaulo('2027-01-14 09:00'));
    const { rows: emails } = await db.execute(
      sql`select 1 from outbox_message where payload->>'notice' = 'bill-overdue'`,
    );
    expect(emails).toHaveLength(1);
    expect(await noticesOf('switch-locked')).toEqual(['first']);
    const before = off.emailSender.delivered.length;
    await start(off, '2027-01-14 10:00');

    await tick(off, '2027-01-14 10:01');

    const kinds = off.emailSender.delivered
      .slice(before)
      .map(({ payload }) => payload.kind);
    expect(kinds).not.toContain('billing.bill-overdue');
    const { rows } = await db.execute(
      sql`select 1 from notification where kind = 'bill_overdue'`,
    );
    expect(rows).toEqual([]);
  });

  it('says on Faturamento that payment is off: no Pagar agora, and the Bill is open, not overdue', async () => {
    await buildLocked();
    const read = async (server: UserHeaderApp) => {
      const res = await server.call({
        as: OWNER,
        church: LOCKED,
        method: 'GET',
        path: '/billing',
      });
      expect(res.statusCode, res.body).toBe(200);
      return res.json();
    };
    at('2027-01-25 10:00');
    await insertPayableCharge();
    expect(await read(on)).toMatchObject({
      isBillingOff: false,
      currentBill: { canPay: true },
    });
    // What the runbook asks before another provider takes over.
    const { rows } = await db.execute(
      sql.raw(runbookQuery('Changing provider')),
    );
    expect(rows).toEqual([
      expect.objectContaining({ provider: 'fake', reference: 'charge-switch' }),
    ]);
    await start(off, '2027-01-26 10:00');

    expect(await read(off)).toMatchObject({
      isBillingOff: true,
      currentBill: { canPay: false, totalCentavos: 9900 },
    });
    expect((await read(off)).currentBill.standing).not.toBe('overdue');
  });
});

/** The locked Church's January, with a payer and a charge that can be paid. */
async function insertPayableCharge() {
  await db.execute(sql`with paying as (
    update bill set payer_legal_name = 'Igreja', payer_document_type = 'cnpj',
      payer_document = '11222333000181', payer_email = 'fin@switch.test',
      payer_street = 'Rua A', payer_number = '1', payer_bairro = 'Centro',
      payer_city = 'São Paulo', payer_uf = 'SP', payer_cep = '01001000'
    where church_id = ${LOCKED} returning id)
    insert into charge (bill_id, provider, reference, kind, state, created_at, state_read_at)
    select id, 'fake', 'charge-switch', 'ordinary', 'payable', '2027-01-05T12:00:00Z', '2027-01-05T12:00:00Z' from paying`);
}
