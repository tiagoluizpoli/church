import {
  addCalendarDays,
  addCalendarMonths,
  type CalendarDay,
  compareCalendarDays,
  compareInstants,
  firstOfMonth,
  now,
} from '@lunalabs/time';
import { beforeEach, describe, expect, it } from 'vitest';
import type { CustomerNoticesInput } from '@/modules/billing/domain/contracts/infrastructure/fake-payment-provider';
import type {
  AuthorizationInput,
  ChargeInput,
  CreatedAuthorization,
  ParseWebhookInput,
  PaymentProvider,
  ProviderCharge,
} from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import { PaymentProviderError } from '@/modules/billing/domain/errors/payment-provider-error';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';

/**
 * What a contract run needs beyond the port: how to see the provider's side
 * and how to make a payer pay. The fake implements it with its controls; the
 * Asaas client (ticket 5) with recorded replies, and the sandbox (ticket 11)
 * with its test endpoints.
 */
export interface PaymentProviderContractSubject {
  /** A provider with no customers and no charges. */
  setUp(): Promise<PaymentProvider>;
  /** The provider's notices still on for a customer. */
  enabledNotices(input: CustomerNoticesInput): Promise<string[]>;
  /** The payer pays the charge, as the provider records it. */
  pay(input: ChargeInput): Promise<void>;
  /** The whole amount goes back to the payer. */
  refund(input: ChargeInput): Promise<void>;
  /** The webhook the provider sent for the charge's latest event. */
  latestWebhook(input: ChargeInput): Promise<ParseWebhookInput>;
  /** A webhook that looks like the provider's but that it never sent. */
  forgedWebhook(): ParseWebhookInput;
  /** Today in the provider's calendar. */
  today(): CalendarDay;
  /** The payer's bank schedules the Pix Automático charge's payment. */
  scheduleInstruction(input: ChargeInput): Promise<void>;
  /** The payer's bank refuses the scheduled attempt. */
  refuseAttempt(input: ChargeInput): Promise<void>;
  /** The payer revokes the active authorization at their bank. */
  revokeAuthorization(input: AuthorizationInput): Promise<void>;
  /** The webhook the provider sent for the authorization's latest event. */
  latestAuthorizationWebhook(
    input: AuthorizationInput,
  ): Promise<ParseWebhookInput>;
}

/** What a subject may be unable to make happen on the provider's side. */
export type ContractGap = 'refund' | 'webhook' | 'pix-automatic';

export interface ContractRun {
  name: string;
  subject: PaymentProviderContractSubject;
  /** The cases that need these are reported as skipped. */
  cannot?: ContractGap[];
  /** False reports the whole suite as skipped. */
  run?: boolean;
}

const CHURCH = ChurchId.from('c0ffee00-0000-4000-8000-000000000001');
const PAYER = { name: 'Igreja Contrato', document: '11222333000181' };
const BILL = 'b111c0de-0000-4000-8000-000000000001';
const OTHER_BILL = 'b111c0de-0000-4000-8000-000000000002';
const UNKNOWN_ID = 'deadbeef-0000-4000-8000-000000000000';
/** The Church's id without hyphens, as Billing sends it. */
const CONTRACT_ID = CHURCH.replaceAll('-', '');

interface RefusalInput {
  call: Promise<unknown>;
}

interface ChargeOptions {
  reference?: string;
}

/** The refusal a call answered, or a failure when it answered anything else. */
async function refusalOf({ call }: RefusalInput): Promise<string> {
  try {
    await call;
  } catch (error) {
    if (error instanceof PaymentProviderError) return error.refusal;
    throw error;
  }
  throw new Error('expected the provider to refuse');
}

/**
 * The payment seam's contract (spec #1551, testing seam 4): every adapter
 * passes these cases, run against the fake always.
 */
export function describePaymentProviderContract({
  name,
  subject,
  cannot = [],
  run = true,
}: ContractRun): void {
  const describeSuite = describe.runIf(run);
  const describePixAutomatic = describe.skipIf(
    cannot.includes('pix-automatic'),
  );
  const needs = (gap: ContractGap) => it.skipIf(cannot.includes(gap));

  describeSuite(`payment provider contract: ${name}`, () => {
    let provider: PaymentProvider;
    let dueDay: CalendarDay;

    beforeEach(async () => {
      provider = await subject.setUp();
      dueDay = addCalendarDays({ day: subject.today(), days: 5 });
    });

    async function customer(): Promise<string> {
      const ensured = await provider.ensureCustomer({
        churchId: CHURCH,
        customer: null,
        payer: PAYER,
      });
      return ensured.customer;
    }

    async function charge({
      reference = BILL,
    }: ChargeOptions = {}): Promise<ProviderCharge> {
      return await provider.createCharge({
        customer: await customer(),
        reference,
        amountCents: provider.minimumChargeCents(),
        dueDay,
      });
    }

    describe('ensure customer', () => {
      it('creates a customer with every notice off, checked now', async () => {
        const before = now();
        const ensured = await provider.ensureCustomer({
          churchId: CHURCH,
          customer: null,
          payer: PAYER,
        });
        expect(
          compareInstants({ left: ensured.noticesCheckedAt, right: before }),
        ).toBeGreaterThanOrEqual(0);
        expect(
          await subject.enabledNotices({ customer: ensured.customer }),
        ).toEqual([]);
      });

      it('updates the customer the Church has, keeping its reference', async () => {
        const first = await customer();
        const again = await provider.ensureCustomer({
          churchId: CHURCH,
          customer: first,
          payer: { ...PAYER, name: 'Igreja Contrato Renomeada' },
        });
        expect(again.customer).toBe(first);
        expect(await subject.enabledNotices({ customer: first })).toEqual([]);
      });

      it('refuses a customer it does not know', async () => {
        expect(
          await refusalOf({
            call: provider.ensureCustomer({
              churchId: CHURCH,
              customer: UNKNOWN_ID,
              payer: PAYER,
            }),
          }),
        ).toBe('unknown-customer');
      });
    });

    describe('create and get a charge', () => {
      it('creates a payable charge for a Bill', async () => {
        const created = await charge();
        expect(created).toMatchObject({
          reference: BILL,
          amountCents: provider.minimumChargeCents(),
          dueDay,
          state: { status: 'payable' },
        });
        expect(
          await provider.getCharge({ chargeId: created.chargeId }),
        ).toEqual(created);
      });

      it('answers the same charge when the Bill is charged again', async () => {
        const first = await charge();
        const again = await charge();
        expect(again.chargeId).toBe(first.chargeId);
      });

      it('answers the same charge while it is paid', async () => {
        const first = await charge();
        await subject.pay({ chargeId: first.chargeId });
        const again = await charge();
        expect(again.chargeId).toBe(first.chargeId);
      });

      needs('refund')(
        'charges a Bill anew once its charge was refunded whole',
        async () => {
          const first = await charge();
          await subject.pay({ chargeId: first.chargeId });
          await subject.refund({ chargeId: first.chargeId });

          const next = await charge();

          expect(next.chargeId).not.toBe(first.chargeId);
          expect(next).toMatchObject({
            reference: BILL,
            state: { status: 'payable' },
          });
          expect(
            (await provider.getCharge({ chargeId: first.chargeId }))?.state
              .status,
          ).toBe('refunded');
        },
      );

      needs('refund')(
        'reads a whole refund as refunded, on the day the money returned or on no day',
        async () => {
          const { chargeId } = await charge();
          await subject.pay({ chargeId });
          await subject.refund({ chargeId });

          const state = (await provider.getCharge({ chargeId }))?.state;

          expect(state).toMatchObject({
            status: 'refunded',
            paidOn: subject.today(),
            refundedCents: provider.minimumChargeCents(),
            whole: true,
          });
          // The port never invents the day: it is the provider's, or null.
          if (state?.status !== 'refunded')
            throw new Error('expected refunded');
          expect([subject.today(), null]).toContain(state.refundedOn);
        },
      );

      it('refuses an amount below its minimum', async () => {
        const below = provider.minimumChargeCents() - 1;
        expect(
          await refusalOf({
            call: provider.createCharge({
              customer: await customer(),
              reference: BILL,
              amountCents: below,
              dueDay,
            }),
          }),
        ).toBe('below-minimum');
      });

      it('answers null for a charge it does not know', async () => {
        expect(await provider.getCharge({ chargeId: UNKNOWN_ID })).toBeNull();
      });

      it('reads a paid charge as paid today', async () => {
        const { chargeId } = await charge();
        await subject.pay({ chargeId });
        expect((await provider.getCharge({ chargeId }))?.state).toEqual({
          status: 'paid',
          paidOn: subject.today(),
        });
      });
    });

    describe("find a Bill's live charge", () => {
      it('answers the charge while it is payable and while it is paid', async () => {
        const created = await charge();
        expect(await provider.findLiveCharge({ reference: BILL })).toEqual(
          created,
        );
        await subject.pay({ chargeId: created.chargeId });
        expect(
          await provider.findLiveCharge({ reference: BILL }),
        ).toMatchObject({
          chargeId: created.chargeId,
          state: { status: 'paid' },
        });
      });

      it("answers null with none, whatever another Bill's charge is", async () => {
        await charge({ reference: OTHER_BILL });
        expect(await provider.findLiveCharge({ reference: BILL })).toBeNull();
      });

      needs('refund')(
        'answers null once it was cancelled or refunded whole',
        async () => {
          const cancelled = await charge();
          await provider.cancelCharge({ chargeId: cancelled.chargeId });
          expect(await provider.findLiveCharge({ reference: BILL })).toBeNull();

          const refunded = await charge();
          await subject.pay({ chargeId: refunded.chargeId });
          await subject.refund({ chargeId: refunded.chargeId });
          expect(await provider.findLiveCharge({ reference: BILL })).toBeNull();
        },
      );
    });

    describe('cancel a charge', () => {
      it('cancels a payable charge, and the Bill can be charged anew', async () => {
        const first = await charge();
        expect(
          await provider.cancelCharge({ chargeId: first.chargeId }),
        ).toEqual({
          outcome: 'cancelled',
        });
        expect(
          (await provider.getCharge({ chargeId: first.chargeId }))?.state,
        ).toEqual({ status: 'cancelled' });
        const next = await charge();
        expect(next.chargeId).not.toBe(first.chargeId);
        expect(next.state).toEqual({ status: 'payable' });
      });

      it('answers "cancelled" again for a charge already cancelled, as a retry after a crash does', async () => {
        const { chargeId } = await charge();
        await provider.cancelCharge({ chargeId });

        expect(await provider.cancelCharge({ chargeId })).toEqual({
          outcome: 'cancelled',
        });
        expect((await provider.getCharge({ chargeId }))?.state).toEqual({
          status: 'cancelled',
        });
      });

      it('answers "already paid" for a paid charge, and leaves it paid', async () => {
        const { chargeId } = await charge();
        await subject.pay({ chargeId });
        expect(await provider.cancelCharge({ chargeId })).toEqual({
          outcome: 'already-paid',
          paidOn: subject.today(),
        });
        expect((await provider.getCharge({ chargeId }))?.state.status).toBe(
          'paid',
        );
      });
    });

    describe('payment instructions', () => {
      it('gives Pix and boleto for a payable charge', async () => {
        const { chargeId } = await charge();
        const { pix, boleto } = await provider.getPaymentInstructions({
          chargeId,
        });
        expect(pix.copyPaste).not.toBe('');
        expect(pix.qrImagePngBase64).not.toBe('');
        expect(boleto?.line).not.toBe('');
        expect(
          compareCalendarDays({
            left: boleto?.validUntil ?? dueDay,
            right: dueDay,
          }),
        ).toBeGreaterThanOrEqual(0);
        expect(boleto).not.toBeNull();
        expect(boleto?.pdfUrl).toEqual(expect.any(String));
      });

      it('gives a receipt once the charge is paid, never before', async () => {
        const { chargeId, receiptUrl } = await charge();
        expect(receiptUrl).toBeNull();
        await subject.pay({ chargeId });
        const paid = await provider.getCharge({ chargeId });
        expect(paid?.receiptUrl).toEqual(expect.any(String));
      });

      it('refuses them for a paid charge', async () => {
        const { chargeId } = await charge();
        await subject.pay({ chargeId });
        expect(
          await refusalOf({
            call: provider.getPaymentInstructions({ chargeId }),
          }),
        ).toBe('not-payable');
      });
    });

    describe('find changed charges', () => {
      needs('refund')(
        'lists every charge changed in the asked states since the day, by cursor',
        async () => {
          const refunded = await charge();
          await subject.pay({ chargeId: refunded.chargeId });
          await subject.refund({ chargeId: refunded.chargeId });
          const alsoRefunded = await charge({ reference: OTHER_BILL });
          await subject.pay({ chargeId: alsoRefunded.chargeId });
          await subject.refund({ chargeId: alsoRefunded.chargeId });
          const payable = await charge({
            reference: 'b111c0de-0000-4000-8000-000000000003',
          });

          // `changedSince` is a lower bound: older charges may come too, so
          // only what must be there and what must not are asserted.
          const listed: ProviderCharge[] = [];
          let page = await provider.findChangedCharges({
            statuses: ['refunded'],
            changedSince: subject.today(),
            cursor: null,
            limit: 1,
          });
          expect(page.nextCursor).not.toBeNull();
          listed.push(...page.charges);
          while (page.nextCursor !== null) {
            page = await provider.findChangedCharges({
              statuses: ['refunded'],
              changedSince: subject.today(),
              cursor: page.nextCursor,
              limit: 1,
            });
            listed.push(...page.charges);
          }

          const listedIds = listed.map(({ chargeId }) => chargeId);
          expect(listedIds).toEqual(
            expect.arrayContaining([refunded.chargeId, alsoRefunded.chargeId]),
          );
          expect(listedIds).not.toContain(payable.chargeId);
          expect(
            listed.filter(({ state }) => state.status !== 'refunded'),
          ).toEqual([]);
        },
      );
    });

    describe('delete customer', () => {
      it('cancels its payable charges and leaves a paid one paid', async () => {
        const owner = await customer();
        const payable = await provider.createCharge({
          customer: owner,
          reference: BILL,
          amountCents: provider.minimumChargeCents(),
          dueDay,
        });
        const paid = await provider.createCharge({
          customer: owner,
          reference: OTHER_BILL,
          amountCents: provider.minimumChargeCents(),
          dueDay,
        });
        await subject.pay({ chargeId: paid.chargeId });

        await provider.deleteCustomer({ customer: owner });

        expect(
          (await provider.getCharge({ chargeId: payable.chargeId }))?.state,
        ).toEqual({ status: 'cancelled' });
        expect(
          (await provider.getCharge({ chargeId: paid.chargeId }))?.state.status,
        ).toBe('paid');
        expect(
          await refusalOf({
            call: provider.createCharge({
              customer: owner,
              reference: 'b111c0de-0000-4000-8000-000000000004',
              amountCents: provider.minimumChargeCents(),
              dueDay,
            }),
          }),
        ).toBe('unknown-customer');
      });
    });

    describe("find a Church's customers", () => {
      it('finds the customer by the Church’s id, and none once it is deleted', async () => {
        const owner = await customer();
        const stranger = ChurchId.from('c0ffee00-0000-4000-8000-000000000002');

        expect(
          await provider.findChurchCustomers({ churchId: CHURCH }),
        ).toEqual([owner]);
        expect(
          await provider.findChurchCustomers({ churchId: stranger }),
        ).toEqual([]);
        await provider.deleteCustomer({ customer: owner });
        expect(
          await provider.findChurchCustomers({ churchId: CHURCH }),
        ).toEqual([]);
      });
    });

    describe('delete customer again', () => {
      it('succeeds for a customer already deleted, as a retried clean-up does', async () => {
        const owner = await customer();
        await provider.deleteCustomer({ customer: owner });
        await expect(
          provider.deleteCustomer({ customer: owner }),
        ).resolves.toBeUndefined();
      });
    });

    describe('parse a webhook', () => {
      needs('webhook')(
        'turns an authentic webhook into a hint naming the charge',
        async () => {
          const { chargeId } = await charge();
          await subject.pay({ chargeId });
          const webhook = await subject.latestWebhook({ chargeId });

          const parsed = await provider.parseWebhook(webhook);
          const again = await provider.parseWebhook(webhook);

          expect(parsed).toMatchObject({
            outcome: 'hint',
            hint: { target: { kind: 'charge', chargeId } },
          });
          // A redelivery carries the same event id.
          expect(again).toEqual(parsed);
          if (parsed.outcome !== 'hint') throw new Error('expected a hint');
          const { eventId, type } = parsed.hint;
          expect(eventId).not.toBe('');
          expect(type).not.toBe('');
        },
      );

      it('refuses a webhook the provider never sent', async () => {
        expect(await provider.parseWebhook(subject.forgedWebhook())).toEqual({
          outcome: 'refused',
          reason: 'unauthentic',
        });
      });
    });

    describePixAutomatic('Pix Automático authorization', () => {
      let owner: string;

      beforeEach(async () => {
        owner = await customer();
      });

      async function authorize(): Promise<CreatedAuthorization> {
        return await provider.createAuthorization({
          customer: owner,
          contractId: CONTRACT_ID,
          reference: BILL,
          amountCents: provider.minimumChargeCents(),
          startDay: addCalendarMonths({
            day: firstOfMonth({ day: subject.today() }),
            months: 1,
          }),
        });
      }

      /** Paid first payment: the authorization is active. */
      async function activate(): Promise<CreatedAuthorization> {
        const created = await authorize();
        await subject.pay({ chargeId: created.firstCharge.chargeId });
        return created;
      }

      async function chargeThrough(
        authorizationId: string,
      ): Promise<ProviderCharge> {
        return await provider.createCharge({
          customer: owner,
          reference: OTHER_BILL,
          amountCents: provider.minimumChargeCents(),
          dueDay,
          authorizationId,
        });
      }

      it('creates a pending authorization whose first payment is the Bill, with its Pix QR code', async () => {
        const created = await authorize();

        expect(created.authorization).toMatchObject({
          customer: owner,
          contractId: CONTRACT_ID,
          status: 'pending',
        });
        expect(created.firstCharge).toMatchObject({
          reference: BILL,
          amountCents: provider.minimumChargeCents(),
          state: { status: 'payable' },
        });
        expect(created.pix.copyPaste).not.toBe('');
        expect(created.pix.qrImagePngBase64).not.toBe('');
        expect(
          await provider.getAuthorization({
            authorizationId: created.authorization.authorizationId,
          }),
        ).toEqual(created.authorization);
      });

      it('answers the pending authorization and its first payment again for the same contract', async () => {
        const first = await authorize();
        const again = await authorize();

        expect(again.authorization.authorizationId).toBe(
          first.authorization.authorizationId,
        );
        expect(again.firstCharge.chargeId).toBe(first.firstCharge.chargeId);
      });

      it('activates the authorization once its first payment is paid', async () => {
        const { authorization, firstCharge } = await activate();

        expect((await provider.getAuthorization(authorization))?.status).toBe(
          'active',
        );
        expect(
          (await provider.getCharge({ chargeId: firstCharge.chargeId }))?.state
            .status,
        ).toBe('paid');
      });

      it('refuses an authorization below the minimum', async () => {
        expect(
          await refusalOf({
            call: provider.createAuthorization({
              customer: owner,
              contractId: CONTRACT_ID,
              reference: BILL,
              amountCents: provider.minimumChargeCents() - 1,
              startDay: addCalendarMonths({
                day: firstOfMonth({ day: subject.today() }),
                months: 1,
              }),
            }),
          }),
        ).toBe('below-minimum');
      });

      it('charges through an active authorization only', async () => {
        const pending = await authorize();
        expect(
          await refusalOf({
            call: chargeThrough(pending.authorization.authorizationId),
          }),
        ).toBe('wrong-state');
        await subject.pay({ chargeId: pending.firstCharge.chargeId });

        const monthly = await chargeThrough(
          pending.authorization.authorizationId,
        );

        expect(monthly).toMatchObject({
          reference: OTHER_BILL,
          dueDay,
          state: { status: 'payable' },
        });
        expect(await refusalOf({ call: chargeThrough(UNKNOWN_ID) })).toBe(
          'unknown-authorization',
        );
      });

      it('answers null for an authorization it does not know', async () => {
        expect(
          await provider.getAuthorization({ authorizationId: UNKNOWN_ID }),
        ).toBeNull();
      });

      it('cancels a live authorization, a second cancel doing no harm', async () => {
        const { authorization } = await activate();

        await provider.cancelAuthorization(authorization);
        await expect(
          provider.cancelAuthorization(authorization),
        ).resolves.toBeUndefined();

        expect((await provider.getAuthorization(authorization))?.status).toBe(
          'cancelled',
        );
        expect(
          await refusalOf({
            call: provider.cancelAuthorization({
              authorizationId: UNKNOWN_ID,
            }),
          }),
        ).toBe('unknown-authorization');
      });

      it('ends an authorization the payer revoked, its webhook naming it', async () => {
        const { authorization } = await activate();

        await subject.revokeAuthorization(authorization);
        const webhook = await subject.latestAuthorizationWebhook(authorization);

        expect((await provider.getAuthorization(authorization))?.status).toBe(
          'cancelled',
        );
        expect(await provider.parseWebhook(webhook)).toMatchObject({
          outcome: 'hint',
          hint: {
            target: {
              kind: 'authorization',
              authorizationId: authorization.authorizationId,
            },
          },
        });
      });

      it('follows a monthly charge’s attempts and retries a refused one', async () => {
        const { authorization } = await activate();
        const monthly = await chargeThrough(authorization.authorizationId);
        const chargeId = monthly.chargeId;
        const retryDay = addCalendarDays({ day: dueDay, days: 1 });

        expect(await provider.getInstruction({ chargeId })).toMatchObject({
          status: 'awaiting',
          attempt: 0,
        });
        expect(
          await refusalOf({
            call: provider.requestRetry({ chargeId, day: retryDay }),
          }),
        ).toBe('wrong-state');
        await subject.scheduleInstruction({ chargeId });
        expect(await provider.getInstruction({ chargeId })).toEqual({
          status: 'scheduled',
          attempt: 0,
          settlesOn: dueDay,
        });
        await subject.refuseAttempt({ chargeId });
        expect((await provider.getInstruction({ chargeId }))?.status).toBe(
          'refused',
        );
        expect(
          await refusalOf({
            call: provider.requestRetry({ chargeId, day: subject.today() }),
          }),
        ).toBe('invalid-request');

        await provider.requestRetry({ chargeId, day: retryDay });

        expect(await provider.getInstruction({ chargeId })).toEqual({
          status: 'scheduled',
          attempt: 1,
          settlesOn: retryDay,
        });
      });

      it('gives Pix only for a Pix Automático charge and for the first payment', async () => {
        const { authorization, firstCharge } = await authorize();
        const first = await provider.getPaymentInstructions({
          chargeId: firstCharge.chargeId,
        });
        await subject.pay({ chargeId: firstCharge.chargeId });
        const monthly = await chargeThrough(authorization.authorizationId);

        const instructions = await provider.getPaymentInstructions({
          chargeId: monthly.chargeId,
        });

        expect(first.boleto).toBeNull();
        expect(first.pix.copyPaste).not.toBe('');
        expect(instructions.boleto).toBeNull();
        expect(instructions.pix.copyPaste).not.toBe('');
      });

      it('answers no instruction for an ordinary charge', async () => {
        const { chargeId } = await charge();

        expect(await provider.getInstruction({ chargeId })).toBeNull();
      });
    });

    it('takes charges from a minimum above zero', () => {
      expect(provider.minimumChargeCents()).toBeGreaterThan(0);
    });
  });
}
