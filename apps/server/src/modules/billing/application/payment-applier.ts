import { now, today } from '@lunalabs/time';
import { z } from 'zod';
import type { IBillMoneyNotices } from '../domain/contracts/application/bill-money-notices';
import type {
  ApplyChargeInput,
  ApplyChargeOutcome,
  CancelAtProviderInput,
  CancelSiblingInput,
  IPaymentApplier,
  PaymentApplierDependencies,
  SiblingCharge,
  StoredChargeOfInput,
} from '../domain/contracts/application/payment-applier';
import type {
  ChargeRepository,
  StoredCharge,
} from '../domain/contracts/infrastructure/charge.repository';
import type { PaymentProvider } from '../domain/contracts/infrastructure/payment-provider';
import type { ProviderCleanUpRepository } from '../domain/contracts/infrastructure/provider-clean-up.repository';
import { billPaymentAnomalyReport } from '../domain/errors/bill-payment-anomaly-error';
import { chargeAdoptionAnomalyOf } from '../domain/services/payment/charge-adoption';
import { chargePaymentOf } from '../domain/services/payment/charge-payment';
import type { ErrorReporter } from '@/shared/domain/contracts/infrastructure/error-reporter';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** The provider's calendar: the day we learnt of an event it gives no day for. */
const PROVIDER_TIME_ZONE = 'America/Sao_Paulo';

const UUID = z.uuid();

/**
 * Applies a charge's state, read again from the provider, to its Bill
 * (spec #1551 sections 6 and 7), under the Bill's lock: its payment history, its
 * status and the charge's state, in one transaction. A read older than the
 * one the charge holds changes nothing. A charge our side lost is found by
 * its reference, the Bill's id, and kept only when it is the customer's we
 * hold for the Bill's Church, for the Bill's total; otherwise the operator is
 * told. A Bill left paid by the apply queues its "payment confirmed", or has it
 * wait for the Service Invoice, in that transaction, and a payable charge still
 * beside it is cancelled. A Bill paid twice, or money on a Bill that owes
 * nothing, is reported after the commit.
 * A Bill whose Church was deleted is still applied: its refund is recorded on
 * it.
 * Under the Church's lock taken first, a change to the Bill then settles the
 * Church in the same transaction (spec #1552, section 7): nothing overdue,
 * it is unlocked with the payment or not at all.
 */
export class PaymentApplier implements IPaymentApplier {
  private readonly paymentProvider: Pick<
    PaymentProvider,
    'provider' | 'cancelCharge' | 'getCharge'
  >;
  private readonly chargeRepository: ChargeRepository;
  private readonly churchAccessRepository: PaymentApplierDependencies['churchAccessRepository'];
  private readonly billSettler: PaymentApplierDependencies['billSettler'];
  private readonly providerCleanUpRepository: Pick<
    ProviderCleanUpRepository,
    'queueCleanUp' | 'removeCleanUp'
  >;
  private readonly unitOfWork: UnitOfWork;
  private readonly errorReporter: ErrorReporter;
  private readonly moneyNotices: Pick<
    IBillMoneyNotices,
    'tellPaymentConfirmed'
  >;

  constructor({
    paymentProvider,
    chargeRepository,
    churchAccessRepository,
    billSettler,
    providerCleanUpRepository,
    unitOfWork,
    errorReporter,
    moneyNotices,
  }: PaymentApplierDependencies) {
    this.paymentProvider = paymentProvider;
    this.chargeRepository = chargeRepository;
    this.churchAccessRepository = churchAccessRepository;
    this.billSettler = billSettler;
    this.providerCleanUpRepository = providerCleanUpRepository;
    this.unitOfWork = unitOfWork;
    this.errorReporter = errorReporter;
    this.moneyNotices = moneyNotices;
  }

  async apply({
    charge,
    readAt,
  }: ApplyChargeInput): Promise<ApplyChargeOutcome> {
    const stored = await this.storedChargeOf({ charge, readAt });
    if (!stored) return 'not-ours';
    const { provider } = this.paymentProvider;
    const repository = this.chargeRepository;
    const applied = await this.unitOfWork.run(async (tx) => {
      const { billId } = stored;
      // The Church's lock before the Bill's, as every other path takes them:
      // settling under it in this transaction then never deadlocks.
      const churchId = await repository.findBillChurch({ billId, tx });
      if (churchId) {
        await this.churchAccessRepository.lockChurch({ churchId, tx });
      }
      const bill = await repository.lockBill({ billId, tx });
      if (!bill) return null;
      // Read under the lock: a cancellation of the Bill's invoice asked for
      // while this waited came first, and only a later payment gets a new one.
      const learntAt = now();
      const learntOn = today({
        instant: learntAt,
        timeZone: PROVIDER_TIME_ZONE,
      });
      const { state } = charge;
      const isNewest = await repository.setChargeState({
        chargeId: stored.id,
        state: state.status,
        at: learntAt,
        readAt,
        tx,
      });
      if (!isNewest) return 'stale' as const;
      const payment = chargePaymentOf({
        billStatus: bill.status,
        chargeId: stored.id,
        amountCentavos: charge.amountCents,
        state,
        history: await repository.listHistory({ billId, tx }),
        learntOn,
      });
      await repository.addHistory({
        billId,
        chargeId: stored.id,
        payments: payment.record,
        learntAt,
        tx,
      });
      for (const change of payment.changes) {
        if (change.kind === 'paid') {
          const { paidOn } = change;
          const { paidWith } = charge;
          await repository.markBillPaid({
            billId,
            paidOn,
            paidWith,
            learntAt,
            tx,
          });
        } else {
          await repository.reopenBill({ billId, at: learntAt, tx });
        }
      }
      // Paid then refunded before we learnt of either: the Bill isn't paid, so no notice.
      const last = payment.changes.at(-1);
      let sibling: SiblingCharge | null = null;
      if (last?.kind === 'paid') {
        const { paidOn } = last;
        await this.moneyNotices.tellPaymentConfirmed({
          billId,
          paidOn,
          learntAt,
          tx,
        });
        // Settled: a payable charge beside this one is cancelled, kept to do in this transaction.
        const payable = await repository.findPayableCharge({ billId, tx });
        if (payable && payable.id !== stored.id) {
          const { reference } = payable;
          const cleanUpId = await this.providerCleanUpRepository.queueCleanUp({
            provider,
            kind: 'cancel-charge',
            reference,
            at: learntAt,
            tx,
          });
          sibling = { reference, cleanUpId };
        }
      }
      // Its Church still the one locked above: a Church deleted since has nothing to unlock.
      if (
        payment.changes.length > 0 &&
        churchId &&
        bill.churchId === churchId
      ) {
        await this.billSettler.settle({ churchId, tx });
      }
      return { bill, anomalies: payment.anomalies, sibling };
    });
    if (!applied) return 'not-ours';
    if (applied === 'stale') return 'stale';
    const { bill, anomalies, sibling } = applied;
    for (const anomaly of anomalies) {
      this.errorReporter.report(
        billPaymentAnomalyReport({
          anomaly,
          billId: bill.billId,
          churchId: bill.churchId,
          chargeReference: stored.reference,
          month: bill.month,
        }),
      );
    }
    if (sibling) await this.cancelSibling({ sibling });
    return 'applied';
  }

  async cancel({ reference }: CancelAtProviderInput): Promise<boolean> {
    const provider = this.paymentProvider;
    const repository = this.chargeRepository;
    const result = await provider.cancelCharge({ chargeId: reference });
    if (result.outcome === 'cancelled') {
      // After the reply: a read begun before it may not show the cancel yet.
      const at = now();
      const stored = await repository.findCharge({
        provider: provider.provider,
        reference,
      });
      if (!stored) return true;
      await this.unitOfWork.run(async (tx) => {
        await repository.lockBill({ billId: stored.billId, tx });
        await repository.setChargeState({
          chargeId: stored.id,
          state: 'cancelled',
          at,
          readAt: at,
          tx,
        });
      });
      return true;
    }
    const readAt = now();
    const read = await provider.getCharge({ chargeId: reference });
    if (read) await this.apply({ charge: read, readAt });
    return false;
  }

  /**
   * The quick way; its clean-up row goes only once it succeeded. A failure
   * leaves the row for `billing.clean-provider`, which retries and reports.
   */
  private async cancelSibling({ sibling }: CancelSiblingInput): Promise<void> {
    const { reference, cleanUpId } = sibling;
    try {
      await this.cancel({ reference });
    } catch {
      return;
    }
    if (cleanUpId) {
      await this.providerCleanUpRepository.removeCleanUp({ id: cleanUpId });
    }
  }

  /** Our row of the charge, or the one our side lost, kept now by its reference. */
  private async storedChargeOf({
    charge,
    readAt,
  }: StoredChargeOfInput): Promise<StoredCharge | null> {
    const { provider } = this.paymentProvider;
    const repository = this.chargeRepository;
    const { chargeId: reference, reference: billId } = charge;
    const kept = await repository.findCharge({ provider, reference });
    if (kept) return kept;
    if (!UUID.safeParse(billId).success) return null;
    const adopted = await this.unitOfWork.run(async (tx) => {
      const bill = await repository.lockBill({ billId, tx });
      if (!bill) return null;
      const { churchId, month } = bill;
      const ourCustomer =
        churchId === null
          ? null
          : await repository.findCustomer({ churchId, provider, tx });
      const anomaly = chargeAdoptionAnomalyOf({
        churchId,
        ourCustomer,
        totalCentavos: bill.totalCentavos,
        customer: charge.customer,
        amountCents: charge.amountCents,
      });
      if (anomaly) return { anomaly, churchId, month, stored: null };
      const stored = await repository.saveCharge({
        billId,
        provider,
        reference,
        state: charge.state.status,
        createdAt: now(),
        readAt,
        tx,
      });
      return { anomaly: null, churchId, month, stored };
    });
    if (!adopted?.anomaly) return adopted?.stored ?? null;
    const { anomaly, churchId, month } = adopted;
    this.errorReporter.report(
      billPaymentAnomalyReport({
        anomaly,
        billId,
        churchId,
        chargeReference: reference,
        month,
      }),
    );
    return null;
  }
}
