import { appConfig } from '@church/app-config';
import { outboxMessage } from '@church/db';
import { addMilliseconds, now, setTestClock } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { testDb as db } from '@/tests/integration/repositories/setup';
import { buildIssueBillsJob } from '@/tests/test-support/bills';
import {
  CHURCH,
  chargesHarness,
  OWNER,
} from '@/tests/test-support/charges-harness';
import {
  buildPayments,
  chargesOf,
  historyOf,
  saveBillingProfile,
} from '@/tests/test-support/payments';

// Three rows, a provider that takes 0.6 of the time per run to answer: each
// run has time for two.

const { fake, steerable, reporter, app, at, buildPaying, billIdOf, deliver } =
  chargesHarness();

const MONTHS = ['2027-03-01', '2027-04-01', '2027-05-01'];
const ANSWER_MS = appConfig.billing.providerRunLimitMs * 0.6;

const jobOf = (name: string) => {
  const job = buildPayments({
    provider: steerable.provider,
    errorReporter: reporter,
    logError: () => {},
  }).jobs.find((built) => built.name === name);
  if (!job) throw new Error(`No job ${name}`);
  return job;
};

/** Three unpaid Bills with a payer and no charge, in the order the jobs read them. */
async function issuedBills() {
  await buildPaying();
  for (const month of MONTHS) {
    at(`${month} 00:05`);
    await buildIssueBillsJob().run();
  }
  at('2027-05-20 09:00');
  await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
  return (await Promise.all(MONTHS.map(billIdOf))).sort();
}

/** The same Bills charged, and each one's charge. */
async function chargedBills() {
  const billIds = await issuedBills();
  await jobOf('billing.create-charges').run();
  const charges = await Promise.all(billIds.map(chargesOf));
  return { billIds, chargeIds: charges.map(([own]) => own?.reference ?? '') };
}

/** Everything the outbox holds of `kind`: one entry per message. */
async function messagesOf(kind: string) {
  const rows = await db.select().from(outboxMessage);
  return rows.filter(
    ({ kind: own, payload }) =>
      own === kind || (payload as { kind?: string }).kind === kind,
  );
}

describe.each([
  {
    name: 'billing.create-charges',
    method: 'createCharge' as const,
    /** The rows, by what the provider is asked for, and what each led to. */
    build: async () => {
      const billIds = await issuedBills();
      return {
        rows: billIds,
        results: async () =>
          (await Promise.all(billIds.map(chargesOf))).map(
            (charges) => charges.length,
          ),
      };
    },
  },
  {
    name: 'billing.notify-bills-issued',
    method: 'getPaymentInstructions' as const,
    build: async () => {
      const { chargeIds } = await chargedBills();
      return {
        rows: chargeIds,
        results: async () => {
          const emails = await messagesOf('billing.transactional');
          // To the Owner, this Church's one billing contact.
          expect(await messagesOf('bill_issued')).toHaveLength(3);
          return chargeIds.map(
            (id) =>
              emails.filter(
                ({ payload }) =>
                  (payload as { chargeReference: string }).chargeReference ===
                  id,
              ).length,
          );
        },
      };
    },
  },
  {
    name: 'billing.process-payment-events',
    method: 'getCharge' as const,
    build: async () => {
      const { billIds, chargeIds } = await chargedBills();
      for (const [index, chargeId] of chargeIds.entries()) {
        at(`2027-05-21 09:0${index}`);
        await deliver((await fake.confirm({ chargeId })).eventId);
      }
      return {
        rows: chargeIds,
        results: async () =>
          (await Promise.all(billIds.map(historyOf))).map(
            (history) => history.length,
          ),
      };
    },
  },
])('the time per run of $name', ({ name, method, build }) => {
  /** Each run's calls to the provider, by row; `failing` rows fail every time. */
  function startJob({ answerMs }: { answerMs: number }) {
    const failing = new Set<string>();
    let asked: string[] = [];
    const answer = async (input: { reference?: string; chargeId?: string }) => {
      const row = input.reference ?? input.chargeId ?? '';
      asked.push(row);
      setTestClock({
        instant: addMilliseconds({ instant: now(), milliseconds: answerMs }),
      });
      if (failing.has(row)) throw new Error('The provider timed out.');
      return await fake[method](input as never);
    };
    steerable.steer(method, answer as never);
    const job = jobOf(name);
    const run = async () => {
      asked = [];
      const failure = await job.run().then(
        () => null,
        (error: Error) => error.message,
      );
      return { asked, failure };
    };
    return { failing, run };
  }

  it('does every row in one run with a fast provider', async () => {
    const { rows, results } = await build();
    const { run } = startJob({ answerMs: 0 });

    expect(await run()).toEqual({ asked: rows, failure: null });
    expect(await results()).toEqual([1, 1, 1]);
  });

  it('stops at the limit with no failure and does the rest in the next run, each row once', async () => {
    const { rows, results } = await build();
    const { run } = startJob({ answerMs: ANSWER_MS });

    expect(await run()).toEqual({ asked: rows.slice(0, 2), failure: null });
    expect(await run()).toEqual({ asked: rows.slice(2), failure: null });
    expect(await run()).toEqual({ asked: [], failure: null });
    expect(await results()).toEqual([1, 1, 1]);
  });

  it('reaches the last row though the first ones time out every time, then tries those again', async () => {
    const { rows, results } = await build();
    const { failing, run } = startJob({ answerMs: ANSWER_MS });
    const front = rows.slice(0, 2);
    for (const row of front) failing.add(row);
    const timedOut = { asked: front, failure: 'The provider timed out.' };

    expect(await run()).toEqual(timedOut);
    expect(await run()).toEqual({ asked: rows.slice(2), failure: null });
    expect(await run()).toEqual(timedOut);
    // Nothing is left behind them, so this run only gets back to the front.
    expect(await run()).toEqual({ asked: [], failure: null });

    failing.clear();
    expect(await run()).toEqual({ asked: front, failure: null });
    expect(await results()).toEqual([1, 1, 1]);
  });
});
