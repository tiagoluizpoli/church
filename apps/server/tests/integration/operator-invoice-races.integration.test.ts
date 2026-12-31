import { bill, church } from '@church/db';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DrizzleServiceInvoiceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-service-invoice.repository';
import { DrizzleOperatorActionRepository } from '@/modules/core/infrastructure/repositories/drizzle-operator-action.repository';
import { testDb as db } from '@/tests/integration/repositories/setup';
import { setUpOperator } from '@/tests/test-support/bill-waiver';
import {
  connect,
  type LockRacer,
  raceOnLock,
  waitForWaiters,
} from '@/tests/test-support/church-lock-holder';
import {
  INVOICE_CHURCH,
  invoicesHarness,
} from '@/tests/test-support/invoice-jobs';
import {
  INVOICE_REASON,
  invoiceActions,
  invoiceOperator,
  type OperatorAnswer,
} from '@/tests/test-support/operator-invoices';
import {
  pauseCall,
  releasePausedCalls,
} from '@/tests/test-support/paused-calls';

// The operator's commands against everything that writes the same Bill, on real
// connections. Two live invoices for it, or a lost request, is the failure.
const {
  fake,
  buildServer,
  at,
  issueAt,
  paidBill,
  refund,
  payAgain,
  insertRow,
  rows,
  states,
  atProvider,
  onlyAtProvider,
} = invoicesHarness();

const serverA = buildServer();
const serverB = buildServer();
const LOCKS_BILL = 'from "bill"%for update';
const MARCH = ['--church', 'igreja-inventada', '--month', '2027-03'];
const REQUESTED_AT = new Date('2027-03-08T13:00:00Z');

const command =
  (name: 'issue-invoice' | 'cancel-invoice', target = MARCH) =>
  () =>
    invoiceOperator({
      argv: [name, ...target, '--reason', INVOICE_REASON, '--confirm'],
    });
const issue = command('issue-invoice');
const cancel = command('cancel-invoice');

/** In this order: each queues on the Bill's lock behind the one before. */
const raceOnBill = (billId: string, racers: LockRacer[]) =>
  raceOnLock({
    lock: {
      text: 'SELECT id FROM bill WHERE id = $1 FOR UPDATE',
      values: [billId],
    },
    waitingFor: LOCKS_BILL,
    racers,
  });

const errorsOf = (answers: unknown[]) =>
  (answers as OperatorAnswer[]).map(({ error }) => error);

/** The command pauses with its row written and the Bill locked. */
const pauseAtRecord = () =>
  pauseCall(DrizzleOperatorActionRepository.prototype, 'record');

/** Runs `query` while `holder`'s transaction is open, and waits until it queues. */
async function whileUncommitted(
  change: { text: string; values: unknown[] },
  racer: () => Promise<OperatorAnswer>,
  beforeCommit = () => {},
): Promise<OperatorAnswer> {
  const holder = await connect();
  try {
    await holder.query('BEGIN');
    await holder.query(change.text, change.values);
    const running = racer();
    await waitForWaiters({ holder, count: 1, query: LOCKS_BILL });
    beforeCommit();
    await holder.query('COMMIT');
    return await running;
  } finally {
    await holder.end();
  }
}

async function waitForOneWaiter(query: string) {
  const holder = await connect();
  try {
    await waitForWaiters({ holder, count: 1, query });
  } finally {
    await holder.end();
  }
}

async function authorisedInvoice() {
  const billId = await paidBill();
  await issueAt('2027-03-05 12:10');
  const { id: invoiceId } = await onlyAtProvider();
  await fake.authorise({ invoiceId });
  await issueAt('2027-03-05 12:20');
  at('2027-03-08 10:00');
  return { billId, invoiceId };
}

beforeEach(async () => {
  await setUpOperator();
  at('2027-03-08 10:00');
});

afterEach(() => {
  releasePausedCalls();
  vi.restoreAllMocks();
});

describe('issue-invoice at the same time as', () => {
  it('itself: one row, one Operator Action, the second refused', async () => {
    const billId = await paidBill();
    const answers = await raceOnBill(billId, [issue, issue]);
    expect(errorsOf(answers)).toEqual([
      null,
      'The Bill already has a live invoice: waiting. Nothing changed.',
    ]);
    expect(await states()).toEqual(['waiting']);
    expect(await invoiceActions()).toHaveLength(1);
  });

  it.each([
    'the command first',
    'the job first',
  ])('the job adding a row, on a Bill paid again after a cancellation: %s', async (order) => {
    const billId = await paidBill();
    await insertRow({
      billId,
      state: 'cancelled',
      origin: 'job',
      createdAt: '2027-03-05 12:10',
      over: { cancelRequestedAt: new Date('2027-03-06T15:00:00Z') },
    });
    await refund(billId, '2027-03-06 13:00');
    await payAgain(billId, '2027-03-08 09:00');
    const isCommandFirst = order === 'the command first';
    const racers = isCommandFirst
      ? [issue, serverA.issue]
      : [serverA.issue, issue];

    const answers = await raceOnBill(billId, racers);

    const { error } = answers[isCommandFirst ? 0 : 1] as OperatorAnswer;
    if (isCommandFirst) expect(error).toBeNull();
    else expect(error).toMatch(/^The Bill already has a live invoice: /);
    expect(await invoiceActions()).toHaveLength(isCommandFirst ? 1 : 0);
    expect(await states()).toEqual(['cancelled', 'sent']);
    await issueAt('2027-03-08 10:10');
    expect(await states()).toEqual(['cancelled', 'sent']);
    await onlyAtProvider();
  });

  it('a refund that commits first: refused', async () => {
    const billId = await paidBill();
    const answer = await whileUncommitted(
      {
        text: "UPDATE bill SET status = 'unpaid', back_to_unpaid_at = now() WHERE id = $1",
        values: [billId],
      },
      issue,
    );
    expect(answer.error).toBe('The Bill is unpaid. Nothing changed.');
    expect(await rows()).toEqual([]);
    expect(await invoiceActions()).toEqual([]);
  });

  it('a refund that waits for it: the row is there, and the job never sends it', async () => {
    const billId = await paidBill();
    const paused = pauseAtRecord();
    const issuing = issue();
    await paused.paused;
    const refunding = refund(billId, '2027-03-08 10:00').execute();
    await waitForOneWaiter('update "bill"');
    paused.release();
    expect((await issuing).error).toBeNull();
    await refunding;
    expect(await states()).toEqual(['waiting']);
    await issueAt('2027-03-08 10:10');
    expect(await atProvider()).toEqual([]);
  });

  it.each([
    '--all-refused first',
    'issue-invoice first',
  ])('--all-refused on the same Bill, %s: one row, one Operator Action', async (order) => {
    const billId = await paidBill();
    await insertRow({
      billId,
      state: 'refused',
      origin: 'job',
      createdAt: '2027-03-05 12:10',
    });
    const all = command('issue-invoice', ['--all-refused']);
    const isAllFirst = order === '--all-refused first';
    const answers = await raceOnBill(
      billId,
      isAllFirst ? [all, issue] : [issue, all],
    );
    // --all-refused skips a Bill that changed meanwhile: no failure of its own.
    expect(errorsOf(answers)).toEqual([
      null,
      isAllFirst
        ? 'The Bill already has a live invoice: waiting. Nothing changed.'
        : null,
    ]);
    expect(await states()).toEqual(['refused', 'waiting']);
    expect(await invoiceActions()).toHaveLength(1);
  });
});

describe('cancel-invoice at the same time as', () => {
  it('itself: one request, one Operator Action, the second refused', async () => {
    const { billId } = await authorisedInvoice();
    const answers = await raceOnBill(billId, [cancel, cancel]);
    expect(errorsOf(answers)).toEqual([
      null,
      'Its cancellation was already asked for on 2027-03-08. Nothing changed.',
    ]);
    expect(await invoiceActions()).toHaveLength(1);
  });

  describe.each([
    ['the 10-minute job', serverA.issue],
    ['the daily check', serverA.check],
  ] as const)('%s writing "authorised"', (_name, runA) => {
    /** A holds the answer "authorised" for a row it read as `sent`; B wrote it already. */
    async function lateAnswer() {
      await paidBill();
      await issueAt('2027-03-08 09:50');
      const { id: invoiceId } = await onlyAtProvider();
      await fake.authorise({ invoiceId });
      at('2027-03-08 10:00');
      const beforeLock = pauseCall(
        DrizzleServiceInvoiceRepository.prototype,
        'lockBill',
      );
      const running = runA();
      await beforeLock.paused;
      await serverB.issue();
      expect(await rows()).toMatchObject([
        { state: 'authorised', cancelRequestedAt: null },
      ]);
      return { beforeLock, running };
    }

    /** The job itself goes on to ask the provider, on the request it kept. */
    async function expectKept() {
      expect(await rows()).toMatchObject([
        { state: 'authorised', cancelRequestedAt: REQUESTED_AT },
      ]);
      expect(await invoiceActions()).toHaveLength(1);
      await issueAt('2027-03-08 10:10');
      expect(await onlyAtProvider()).toMatchObject({ state: 'cancelling' });
    }

    it('keeps the request made before the answer is written', async () => {
      const { beforeLock, running } = await lateAnswer();
      const atRecord = pauseAtRecord();
      const cancelling = cancel();
      await atRecord.paused;
      beforeLock.release();
      await waitForOneWaiter(LOCKS_BILL);
      atRecord.release();
      expect((await cancelling).error).toBeNull();
      await running;
      await expectKept();
    });

    it('keeps the request made while the answer is being written', async () => {
      const { beforeLock, running } = await lateAnswer();
      const atSave = pauseCall(
        DrizzleServiceInvoiceRepository.prototype,
        'saveState',
      );
      beforeLock.release();
      await atSave.paused;
      const cancelling = cancel();
      await waitForOneWaiter(LOCKS_BILL);
      atSave.release();
      await running;
      expect((await cancelling).error).toBeNull();
      await expectKept();
    });
  });

  it('a payment learnt while it waits: the request is the later one, so no new invoice comes by itself', async () => {
    const { billId, invoiceId } = await authorisedInvoice();
    await refund(billId, '2027-03-07 10:00');
    const answer = await whileUncommitted(
      {
        text: "UPDATE bill SET status = 'paid', paid_learnt_at = '2027-03-08T13:00:30Z' WHERE id = $1",
        values: [billId],
      },
      cancel,
      () => at('2027-03-08 10:01'),
    );
    expect(answer.error).toBeNull();
    await issueAt('2027-03-08 10:10');
    await fake.finishCancellation({ invoiceId });
    await issueAt('2027-03-08 10:20');
    await issueAt('2027-03-08 10:30');
    expect(await states()).toEqual(['cancelled']);
  });

  it('a payment that waits for it: the Bill, paid again after the request, gets its new invoice', async () => {
    const { billId, invoiceId } = await authorisedInvoice();
    await refund(billId, '2027-03-07 10:00');
    const paused = pauseAtRecord();
    const cancelling = cancel();
    await paused.paused;
    const paying = payAgain(billId, '2027-03-08 10:01').execute();
    await waitForOneWaiter('update "bill"');
    paused.release();
    expect((await cancelling).error).toBeNull();
    await paying;
    await issueAt('2027-03-08 10:10');
    await fake.finishCancellation({ invoiceId });
    await issueAt('2027-03-08 10:20');
    await issueAt('2027-03-08 10:30');
    expect(await states()).toEqual(['cancelled', 'sent']);
  });
});

describe('the Church deleted at the same time', () => {
  const DELETE_CHURCH = {
    text: 'DELETE FROM church WHERE id = $1',
    values: [INVOICE_CHURCH],
  };
  const CASES = [
    ['issue-invoice', () => paidBill()],
    ['cancel-invoice', async () => (await authorisedInvoice()).billId],
  ] as const;

  it.each(
    CASES,
  )('first: %s still works, and names no Church', async (name, setUp) => {
    const billId = await setUp();
    const answer = await whileUncommitted(
      DELETE_CHURCH,
      command(name, ['--bill', billId]),
    );
    expect(answer.error).toBeNull();
    expect(answer.printed[0]).toBe('Church: deleted.');
    expect(await invoiceActions()).toMatchObject([
      { churchId: null, churchName: null },
    ]);
  });

  it.each(
    CASES,
  )('waiting for %s: both commit, and the record keeps the Church', async (name, setUp) => {
    const billId = await setUp();
    const paused = pauseAtRecord();
    const running = command(name)();
    await paused.paused;
    const deleting = db
      .delete(church)
      .where(eq(church.id, INVOICE_CHURCH))
      .execute();
    await waitForOneWaiter('delete from "church"');
    paused.release();
    expect((await running).error).toBeNull();
    await deleting;
    const [stored] = await db.select().from(bill).where(eq(bill.id, billId));
    expect(stored?.churchId).toBeNull();
    expect(await rows()).toHaveLength(1);
    expect(await invoiceActions()).toMatchObject([
      { churchId: INVOICE_CHURCH, churchName: 'Igreja Inventada' },
    ]);
  });
});
