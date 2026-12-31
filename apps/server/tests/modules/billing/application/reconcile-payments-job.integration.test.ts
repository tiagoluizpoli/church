import { bill } from '@church/db';
import { parseCalendarDay } from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import type { BillPaymentAnomaly } from '@/modules/billing/domain/errors/bill-payment-anomaly-error';
import {
  ANOMALY_TAG,
  BILL_TAG,
  BillPaymentAnomalyError,
  CHARGE_TAG,
} from '@/modules/billing/domain/errors/bill-payment-anomaly-error';
import { BILL_MONTH_TAG } from '@/modules/billing/domain/errors/bill-price-missing-error';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { testDb as db } from '@/tests/integration/repositories/setup';
import {
  APRIL,
  CHURCH,
  chargesHarness,
  OWNER,
} from '@/tests/test-support/charges-harness';
import {
  billStateOf,
  buildPayments,
  chargesOf,
  historyOf,
  PAYER_PROFILE,
  saveBillingProfile,
} from '@/tests/test-support/payments';

const {
  fake,
  steerable,
  reporter,
  app,
  at,
  tick,
  buildPaying,
  billIdOf,
  chargedBillOf,
  chargedApril,
  deliver,
} = chargesHarness();

const standingAt = async (wallClock: string) => {
  at(wallClock);
  return (
    await app().call({
      as: OWNER,
      church: CHURCH,
      method: 'GET',
      path: '/billing/standing',
    })
  ).json();
};

describe('billing.reconcile-payments', () => {
  const reconcile = async (wallClock: string) => {
    at(wallClock);
    const job = buildPayments({
      provider: steerable.provider,
      errorReporter: reporter,
    }).jobs.find(({ name }) => name === 'billing.reconcile-payments');
    await job?.run();
  };

  it('pays a Bill whose webhook was lost', async () => {
    const { billId, chargeId } = await chargedApril();
    at('2027-04-05 10:00');
    await fake.confirm({ chargeId });

    await reconcile('2027-04-06 03:00');

    expect(await billStateOf(billId)).toMatchObject({
      status: 'paid',
      paidOn: '2027-04-05',
    });
  });

  it('writes a line naming the Bill and the charge when reading a payable charge fails, and goes on', async () => {
    const { billId, chargeId } = await chargedApril();
    const lines: string[] = [];
    // The provider's message echoes the payer: it must never reach the line.
    steerable.steer('getCharge', async () => {
      throw new Error(`Refused for ${PAYER_PROFILE.legalName}.`);
    });
    at('2027-04-06 03:00');
    const job = buildPayments({
      provider: steerable.provider,
      errorReporter: reporter,
      logError: (line) => lines.push(line),
    }).jobs.find(({ name }) => name === 'billing.reconcile-payments');

    await expect(job?.run()).rejects.toThrow('Refused for');

    expect(
      lines.filter((line) => line.startsWith('[billing.reconcile-payments]')),
    ).toEqual([
      `[billing.reconcile-payments] charging failed bill=${billId} charge=${chargeId} error=Error`,
    ]);
    expect(JSON.stringify(lines)).not.toContain(PAYER_PROFILE.legalName);
  });

  it('finds a charge our side lost, by the Bill’s reference, and applies it', async () => {
    await buildPaying();
    at('2027-03-20 10:00');
    await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
    steerable.steer('createCharge', async (input) => {
      await fake.createCharge(input);
      throw new Error('The answer was lost.');
    });
    await tick('2027-04-01 00:05');
    await tick('2027-04-01 00:07');
    const billId = await billIdOf(APRIL);
    expect(await chargesOf(billId)).toEqual([]);
    steerable.release('createCharge');
    const lost = await fake.findChargeOfMonth({
      churchId: ChurchId.from(CHURCH),
      month: parseCalendarDay({ value: APRIL }),
    });
    at('2027-04-05 10:00');
    await fake.confirm({ chargeId: lost?.chargeId ?? '' });

    await reconcile('2027-04-06 03:00');

    expect(await chargesOf(billId)).toEqual([
      { reference: lost?.chargeId, state: 'paid' },
    ]);
    expect(await billStateOf(billId)).toMatchObject({
      status: 'paid',
      paidOn: '2027-04-05',
    });
  });

  describe('a charge our side never kept, naming a Bill (#1551 final review S1)', () => {
    const STRANGER = ChurchId.from('c0ffee00-0000-4000-8000-000000000003');

    /** April's Bill issued, its charge made by `make` and its answer lost. */
    async function lostCharge(
      make: (input: Parameters<typeof fake.createCharge>[0]) => Promise<string>,
    ): Promise<{ billId: string; lost: string }> {
      await buildPaying();
      at('2027-03-20 10:00');
      await saveBillingProfile({ server: app(), as: OWNER, church: CHURCH });
      let lost = '';
      steerable.steer('createCharge', async (input) => {
        lost = await make(input);
        throw new Error('The answer was lost.');
      });
      await tick('2027-04-01 00:05');
      await tick('2027-04-01 00:07');
      steerable.release('createCharge');
      return { billId: await billIdOf(APRIL), lost };
    }

    const reported = () =>
      reporter.reports.flatMap(({ error, tags }) =>
        error instanceof BillPaymentAnomalyError
          ? [{ anomaly: error.anomaly, billId: error.billId, tags }]
          : [],
      );

    /** The report of one not kept: all four tags, April's month among them. */
    const notKept = (
      anomaly: BillPaymentAnomaly,
      { billId, lost }: { billId: string; lost: string },
    ) => ({
      anomaly,
      billId,
      tags: {
        [BILL_TAG]: billId,
        [CHARGE_TAG]: lost,
        [BILL_MONTH_TAG]: APRIL,
        [ANOMALY_TAG]: anomaly,
      },
    });

    it('keeps nothing of one for another amount, and reports it', async () => {
      const { billId, lost } = await lostCharge(async (input) => {
        const made = await fake.createCharge({
          ...input,
          amountCents: input.amountCents - 100,
        });
        return made.chargeId;
      });

      await reconcile('2027-04-06 03:00');

      expect(await chargesOf(billId)).toEqual([]);
      expect(reported()).toEqual([notKept('other-amount', { billId, lost })]);
    });

    it('keeps nothing of one of another customer, and reports it', async () => {
      const { billId, lost } = await lostCharge(async (input) => {
        const { customer } = await fake.ensureCustomer({
          churchId: STRANGER,
          customer: null,
          payer: { name: 'Igreja Vizinha', document: '11444777000161' },
        });
        const made = await fake.createCharge({ ...input, customer });
        return made.chargeId;
      });

      await reconcile('2027-04-06 03:00');

      expect(await chargesOf(billId)).toEqual([]);
      expect(reported()).toEqual([notKept('other-customer', { billId, lost })]);
    });

    it('keeps nothing of one paid on a Bill whose Church was deleted, and reports it', async () => {
      const { billId, lost } = await lostCharge(async (input) => {
        const made = await fake.createCharge(input);
        return made.chargeId;
      });
      await db.update(bill).set({ churchId: null }).where(eq(bill.id, billId));
      at('2027-04-05 10:00');
      await deliver((await fake.confirm({ chargeId: lost })).eventId);

      await tick('2027-04-05 10:02');

      expect(await chargesOf(billId)).toEqual([]);
      expect(await billStateOf(billId)).toMatchObject({ status: 'unpaid' });
      expect(reported()).toEqual([notKept('church-gone', { billId, lost })]);
    });
  });

  it('reopens a Bill whose refund webhook was lost, from the reversals of the last 180 days', async () => {
    const { billId, chargeId } = await chargedApril();
    at('2027-04-05 10:00');
    await deliver((await fake.confirm({ chargeId })).eventId);
    await tick('2027-04-05 10:02');
    at('2027-06-01 10:00');
    await fake.refund({ chargeId });

    await reconcile('2027-06-02 03:00');

    expect(await billStateOf(billId)).toMatchObject({
      status: 'unpaid',
      backToUnpaid: true,
    });
    expect((await historyOf(billId)).at(-1)).toMatchObject({
      kind: 'refunded',
      happenedOn: '2027-06-01',
    });
  });

  it('keeps a Bill paid on 11/01 and learnt on 13/01 on time: never overdue on 11, 12, 13 or 14/01', async () => {
    const { billId, chargeId } = await chargedBillOf({
      month: '2027-01-01',
      payerSavedAt: '2026-12-20 10:00',
    });
    at('2027-01-11 10:00');
    await fake.confirm({ chargeId });

    expect((await standingAt('2027-01-11 23:00')).overdueBills).toEqual([]);
    expect((await standingAt('2027-01-12 23:00')).overdueBills).toEqual([]);
    await reconcile('2027-01-13 03:00');
    expect(await billStateOf(billId)).toEqual({
      status: 'paid',
      paidOn: '2027-01-11',
      paidWith: 'pix',
      paidLearntAt: '2027-01-13T06:00:00.000Z',
      backToUnpaid: false,
    });
    expect((await standingAt('2027-01-13 23:00')).overdueBills).toEqual([]);
    expect((await standingAt('2027-01-14 00:00')).overdueBills).toEqual([]);
  });

  it('makes a Bill refunded on 01/03 and found on Fri 05/03 overdue that day: 05/03, 12/03, 17/03, Lock 20/03', async () => {
    const { billId, chargeId } = await chargedBillOf({
      month: '2027-02-01',
      payerSavedAt: '2027-01-20 10:00',
    });
    at('2027-02-08 10:00');
    await deliver((await fake.confirm({ chargeId })).eventId);
    await tick('2027-02-08 10:02');
    at('2027-03-01 10:00');
    await fake.refund({ chargeId });

    expect((await standingAt('2027-03-04 10:00')).overdueBills).toEqual([]);
    await reconcile('2027-03-05 03:00');

    expect((await standingAt('2027-03-05 10:00')).overdueBills).toEqual([
      {
        billId,
        month: '2027-02-01',
        amountCentavos: 9900,
        dueOn: '2027-02-10',
        daysLate: 0,
        firstNoticeOn: '2027-03-05',
        reminderOn: '2027-03-12',
        lastNoticeOn: '2027-03-17',
        lockOn: '2027-03-20',
      },
    ]);
  });

  describe('a payable charge on a Bill nobody owes', () => {
    /** 2027-04-10 + 365 days, through 29/02/2028: the boleto's last day is 2028-04-09. */
    const EXPIRED = '2028-04-10 09:00';
    const pay = (billId: string) =>
      app().call({
        as: OWNER,
        church: CHURCH,
        method: 'GET',
        path: `/billing/bills/${billId}/payment`,
      });

    it('cancels the new charge of a Bill paid through the charge it replaced', async () => {
      const { billId, chargeId: first } = await chargedApril();
      at(EXPIRED);
      expect((await pay(billId)).statusCode).toBe(200);
      const [, renewed] = await chargesOf(billId);
      const second = renewed?.reference ?? '';
      // The cancelled charge's Pix QR was paid anyway: the provider says so.
      const read = await fake.getCharge({ chargeId: first });
      steerable.steer('getCharge', async ({ chargeId }) =>
        chargeId === first && read
          ? {
              ...read,
              state: {
                status: 'paid',
                paidOn: parseCalendarDay({ value: '2028-04-11' }),
              },
            }
          : await fake.getCharge({ chargeId }),
      );
      const [cancelledEvent] = (
        await fake.listEvents({ chargeId: first })
      ).filter(({ type }) => type === 'cancelled');
      at('2028-04-11 10:00');
      await deliver(cancelledEvent?.eventId ?? '');
      await tick('2028-04-11 10:02');
      expect(await billStateOf(billId)).toMatchObject({ status: 'paid' });

      await reconcile('2028-04-12 03:00');

      expect(await chargesOf(billId)).toEqual([
        { reference: first, state: 'paid' },
        { reference: second, state: 'cancelled' },
      ]);
      expect((await fake.getCharge({ chargeId: second }))?.state).toEqual({
        status: 'cancelled',
      });
      expect(await billStateOf(billId)).toMatchObject({
        status: 'paid',
        paidOn: '2028-04-11',
      });
    });

    describe('a payment the provider took on a cancelled charge (#1551 final review S6)', () => {
      /** April's charge renewed; the cancelled one's Pix QR is then paid anyway. */
      async function paidAfterItsCancel() {
        const { billId, chargeId: first } = await chargedApril();
        at(EXPIRED);
        expect((await pay(billId)).statusCode).toBe(200);
        const [, renewed] = await chargesOf(billId);
        const read = await fake.getCharge({ chargeId: first });
        steerable.steer('getCharge', async ({ chargeId }) =>
          chargeId === first && read
            ? {
                ...read,
                state: {
                  status: 'paid',
                  paidOn: parseCalendarDay({ value: '2028-04-11' }),
                },
              }
            : await fake.getCharge({ chargeId }),
        );
        return { billId, first, second: renewed?.reference ?? '' };
      }

      it('is learnt without its webhook, and the charge beside it cancelled', async () => {
        const { billId, first, second } = await paidAfterItsCancel();

        await reconcile('2028-04-12 03:00');

        expect(await billStateOf(billId)).toMatchObject({
          status: 'paid',
          paidOn: '2028-04-11',
        });
        expect(await chargesOf(billId)).toEqual([
          { reference: first, state: 'paid' },
          { reference: second, state: 'cancelled' },
        ]);
        expect((await fake.getCharge({ chargeId: second }))?.state).toEqual({
          status: 'cancelled',
        });
      });

      it('cancels the charge beside it in the run that applies it, not a day later', async () => {
        const { billId, first, second } = await paidAfterItsCancel();
        const [cancelledEvent] = (
          await fake.listEvents({ chargeId: first })
        ).filter(({ type }) => type === 'cancelled');
        at('2028-04-11 10:00');
        await deliver(cancelledEvent?.eventId ?? '');

        // Only the hint job: billing.reconcile-payments would cancel it too.
        at('2028-04-11 10:02');
        await buildPayments({
          provider: steerable.provider,
          errorReporter: reporter,
        })
          .jobs.find(({ name }) => name === 'billing.process-payment-events')
          ?.run();

        expect(await billStateOf(billId)).toMatchObject({ status: 'paid' });
        expect((await fake.getCharge({ chargeId: second }))?.state).toEqual({
          status: 'cancelled',
        });
        expect(await chargesOf(billId)).toEqual([
          { reference: first, state: 'paid' },
          { reference: second, state: 'cancelled' },
        ]);
      });
    });

    it('cancels the payable charge of a forgiven Bill', async () => {
      const { billId, chargeId } = await chargedApril();
      // The Platform Operator waives the Bill after it was charged.
      await db
        .update(bill)
        .set({ status: 'forgiven', forgivenReason: 'waived' })
        .where(eq(bill.id, billId));

      await reconcile('2027-04-06 03:00');

      expect(await chargesOf(billId)).toEqual([
        { reference: chargeId, state: 'cancelled' },
      ]);
      expect((await fake.getCharge({ chargeId }))?.state).toEqual({
        status: 'cancelled',
      });
      expect(await billStateOf(billId)).toMatchObject({ status: 'forgiven' });
    });
  });
});
