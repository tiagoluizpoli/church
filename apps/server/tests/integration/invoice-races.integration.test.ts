import { church, fakeProviderInvoice, outboxMessage } from '@church/db';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { InvoiceAnswerPendingError } from '@/modules/billing/domain/errors/invoice-answer-pending-error';
import { InvoiceProviderError } from '@/modules/billing/domain/errors/invoice-provider-error';
import { DrizzleServiceInvoiceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-service-invoice.repository';
import { testDb as db } from '@/tests/integration/repositories/setup';
import {
  connect,
  raceOnLock,
  waitForWaiters,
} from '@/tests/test-support/church-lock-holder';
import {
  INVOICE_CHURCH,
  invoicesHarness,
} from '@/tests/test-support/invoice-jobs';
import {
  pauseCall,
  releasePausedCalls,
} from '@/tests/test-support/paused-calls';

// Every invoice here is of one Bill: two at the provider is the failure.
const {
  fake,
  steerable,
  buildServer,
  at,
  issueAt,
  checkAt,
  paidBill,
  refund,
  insertRow,
  rows,
  states,
  atProvider,
  onlyAtProvider,
  reports,
} = invoicesHarness();

const serverA = buildServer();
const serverB = buildServer();
const LOCKS_BILL = 'from "bill"%for update';

type Server = ReturnType<typeof buildServer>;

/** One run; it may only fail because the other server's try is under way. */
const issueOn = (server: Server) => () =>
  server.issue().catch((error: unknown) => {
    if (!(error instanceof InvoiceAnswerPendingError)) throw error;
  });

function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, opened };
}

afterEach(() => {
  releasePausedCalls();
});

describe('two servers run the job', () => {
  const ORDERS = [
    ['A first', [serverA, serverB]],
    ['B first', [serverB, serverA]],
  ] as const;

  it.each(
    ORDERS,
  )('adds one row and sends one invoice, %s', async (_name, servers) => {
    const billId = await paidBill();
    at('2027-03-05 12:10');
    await raceOnLock({
      lock: {
        text: 'SELECT id FROM bill WHERE id = $1 FOR UPDATE',
        values: [billId],
      },
      waitingFor: LOCKS_BILL,
      racers: servers.map(issueOn),
    });
    expect(await rows()).toHaveLength(1);
    await onlyAtProvider();
  });

  it('adds none when the other server already had it refused', async () => {
    await paidBill();
    at('2027-03-05 12:10');
    const paused = pauseCall(
      DrizzleServiceInvoiceRepository.prototype,
      'lockBill',
    );
    const slow = serverA.issue();
    await paused.paused;
    steerable.steer('issue', () =>
      Promise.reject(
        new InvoiceProviderError({ refusal: 'invalid-request', message: 'no' }),
      ),
    );
    await serverB.issue();
    steerable.release('issue');
    paused.release();
    await slow;
    expect(await states()).toEqual(['refused']);
    expect(await atProvider()).toEqual([]);
  });

  it.each(ORDERS)('sends a waiting row once, %s', async (_name, servers) => {
    const billId = await paidBill();
    await insertRow({ billId, origin: 'job', createdAt: '2027-03-05 12:05' });
    at('2027-03-05 12:10');
    // Both have searched, and found nothing, before either goes on.
    const bothSearched = gate();
    let searches = 0;
    steerable.steer('list', async (input) => {
      const found = await fake.list(input);
      searches += 1;
      if (searches === 2) bothSearched.open();
      await bothSearched.opened;
      return found;
    });
    await raceOnLock({
      lock: {
        text: 'SELECT id FROM bill WHERE id = $1 FOR UPDATE',
        values: [billId],
      },
      waitingFor: LOCKS_BILL,
      racers: servers.map(issueOn),
    });
    expect(await states()).toEqual(['sent']);
    await onlyAtProvider();
  });
});

describe('a server that freezes between its search and its send', () => {
  /** A's search answers "none" and then hangs until the gate opens. */
  async function freezeA() {
    await paidBill();
    at('2027-03-05 12:10');
    const awake = gate();
    const searched = gate();
    steerable.steer('list', async (input) => {
      const found = await fake.list(input);
      searched.open();
      await awake.opened;
      return found;
    });
    const running = issueOn(serverA)();
    await searched.opened;
    steerable.release('list');
    return { wake: awake.open, running };
  }

  it('creates none when it wakes after the next try', async () => {
    const { wake, running } = await freezeA();
    at('2027-03-05 12:20');
    await serverB.issue();
    wake();
    await running;
    await onlyAtProvider();
    expect(await states()).toEqual(['sent']);
  });

  it('creates none when it wakes too late, before the next try', async () => {
    const { wake, running } = await freezeA();
    at('2027-03-05 12:20');
    wake();
    await running;
    expect(await atProvider()).toEqual([]);
    await serverB.issue();
    await onlyAtProvider();
  });

  it('creates its own when it wakes in time, and the next try adopts it', async () => {
    const { wake, running } = await freezeA();
    at('2027-03-05 12:11');
    wake();
    await running;
    at('2027-03-05 12:20');
    await serverB.issue();
    await onlyAtProvider();
    expect(await states()).toEqual(['sent']);
  });
});

describe('a crash while creating', () => {
  it('adopts one created before the crash', async () => {
    await paidBill();
    steerable.steer('issue', async (input) => {
      await fake.issue(input);
      throw new Error('crash');
    });
    await expect(issueAt('2027-03-05 12:10')).rejects.toThrow('crash');
    steerable.release('issue');
    expect(await states()).toEqual(['waiting']);

    await issueAt('2027-03-05 12:20');

    const invoice = await onlyAtProvider();
    expect(await rows()).toMatchObject([
      { state: 'sent', providerInvoiceId: invoice.id },
    ]);
  });

  it('creates one when it crashed before', async () => {
    await paidBill();
    steerable.steer('issue', () => Promise.reject(new Error('crash')));
    await expect(issueAt('2027-03-05 12:10')).rejects.toThrow('crash');
    steerable.release('issue');
    await issueAt('2027-03-05 12:20');
    await onlyAtProvider();
    expect(await states()).toEqual(['sent']);
  });
});

describe('an answer lost, its invoice listed only later', () => {
  /** Created at 12:10, its answer lost; hidden from every list until told. */
  async function losesAnswer() {
    await paidBill();
    steerable.steer('issue', async (input) => {
      await fake.issue(input);
      throw new TypeError('fetch failed');
    });
    steerable.steer('list', async () => []);
    await expect(issueAt('2027-03-05 12:10')).rejects.toThrow('fetch failed');
    steerable.release('issue');
  }

  it('waits through the retries at 2 and 6 minutes, then adopts it', async () => {
    await losesAnswer();
    for (const time of ['12:12', '12:16']) {
      await expect(issueAt(`2027-03-05 ${time}`)).rejects.toBeInstanceOf(
        InvoiceAnswerPendingError,
      );
    }
    await onlyAtProvider();
    steerable.release('list');
    await issueAt('2027-03-05 12:24');
    await onlyAtProvider();
    expect(await states()).toEqual(['sent']);
  });

  it('adopts it at the first retry when it is listed by then', async () => {
    await losesAnswer();
    steerable.release('list');
    await issueAt('2027-03-05 12:12');
    await onlyAtProvider();
    expect(await states()).toEqual(['sent']);
  });
});

describe('a refund learnt while sending', () => {
  it('sends none when the refund commits first', async () => {
    const billId = await paidBill();
    await insertRow({ billId, origin: 'job', createdAt: '2027-03-05 12:05' });
    at('2027-03-05 12:10');
    const refunding = await connect();
    try {
      await refunding.query('BEGIN');
      await refunding.query(
        "UPDATE bill SET status = 'unpaid', back_to_unpaid_at = $2 WHERE id = $1",
        [billId, '2027-03-05T15:09:00Z'],
      );
      const running = serverA.issue();
      // Without the lock the run would end at once, on the Bill as it was.
      await Promise.race([
        waitForWaiters({ holder: refunding, count: 1, query: LOCKS_BILL }),
        running,
      ]);
      await refunding.query('COMMIT');
      await running;
    } finally {
      await refunding.end();
    }
    expect(await atProvider()).toEqual([]);
    expect(await rows()).toEqual([]);
  });

  it('follows the one sent when the refund comes after, and reports it once valid, once', async () => {
    const billId = await paidBill();
    steerable.steer('issue', async (input) => {
      await refund(billId, '2027-03-05 12:10');
      return fake.issue(input);
    });
    await issueAt('2027-03-05 12:10');
    steerable.release('issue');
    expect(reports()).toEqual([]);
    const { id } = await onlyAtProvider();
    await fake.authorise({ invoiceId: id });
    await issueAt('2027-03-05 12:20');
    await issueAt('2027-03-05 12:30');
    expect(await states()).toEqual(['authorised']);
    expect(reports()).toEqual([
      { kind: 'valid-on-unpaid-bill', named: [billId] },
    ]);
  });
});

describe('a Church deleted while sending', () => {
  const deleteChurch = () =>
    db.delete(church).where(eq(church.id, INVOICE_CHURCH));

  async function expectOneAndNoMessage() {
    await onlyAtProvider();
    expect(await states()).toEqual(['sent']);
    expect(await db.select().from(outboxMessage)).toEqual([]);
  }

  it('sends the one invoice when it goes before the try', async () => {
    const billId = await paidBill();
    await insertRow({ billId, origin: 'job', createdAt: '2027-03-05 12:05' });
    const paused = pauseCall(
      DrizzleServiceInvoiceRepository.prototype,
      'listWaiting',
    );
    at('2027-03-05 12:10');
    const running = serverA.issue();
    await paused.paused;
    await deleteChurch();
    paused.release();
    await running;
    await expectOneAndNoMessage();
  });

  it('keeps the row and the one invoice when it goes during the call', async () => {
    await paidBill();
    steerable.steer('issue', async (input) => {
      const invoice = await fake.issue(input);
      await deleteChurch();
      return invoice;
    });
    await issueAt('2027-03-05 12:10');
    steerable.release('issue');
    await issueAt('2027-03-05 12:20');
    await expectOneAndNoMessage();
  });
});

describe('an old invoice that turns out valid beside a replacement', () => {
  /** Refused, and an operator's row waits to replace it. */
  async function replacing() {
    const billId = await paidBill();
    await issueAt('2027-03-05 12:10');
    const { id: invoiceId } = await onlyAtProvider();
    await fake.refuse({ invoiceId });
    await issueAt('2027-03-05 12:20');
    await insertRow({ billId, createdAt: '2027-03-05 14:00' });
    const authorise = () =>
      db
        .update(fakeProviderInvoice)
        .set({ state: 'authorised' })
        .where(eq(fakeProviderInvoice.id, invoiceId));
    return { billId, authorise };
  }

  it('drops the replacement when it is valid by the fresh read', async () => {
    const { authorise } = await replacing();
    await authorise();
    await issueAt('2027-03-05 14:10');
    await onlyAtProvider();
    expect(await states()).toEqual(['authorised']);
  });

  it('is reported by the daily check when it turns valid after that read', async () => {
    const { billId, authorise } = await replacing();
    steerable.steer('issue', async (input) => {
      await authorise();
      return fake.issue(input);
    });
    await issueAt('2027-03-05 14:10');
    steerable.release('issue');
    await checkAt('2027-03-05 20:00');
    expect(reports()).toContainEqual({ kind: 'two-live', named: [billId] });
  });
});
