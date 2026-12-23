import { now, today } from '@lunalabs/time';
import { z } from 'zod';
import type { IBillMoneyNotices } from '../domain/contracts/application/bill-money-notices';
import type {
  ApplyChargeInput,
  ApplyChargeOutcome,
  IPaymentApplier,
  PaymentApplierDependencies,
  StoredChargeOfInput,
} from '../domain/contracts/application/payment-applier';
import type {
  ChargeRepository,
  StoredCharge,
} from '../domain/contracts/infrastructure/charge.repository';
import type { PaymentProviderName } from '../domain/contracts/infrastructure/payment-provider';
import {
  BILL_TAG,
  BillPaymentAnomalyError,
  CHARGE_TAG,
} from '../domain/errors/bill-payment-anomaly-error';
import { chargePaymentOf } from '../domain/services/payment/charge-payment';
import type { ErrorReporter } from '@/shared/domain/contracts/infrastructure/error-reporter';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** The provider's calendar: the day we learnt of an event it gives no day for. */
const PROVIDER_TIME_ZONE = 'America/Sao_Paulo';

const UUID = z.uuid();

/**
 * Applies a charge's state, read again from the provider, to its Bill (spec
 * #1551 sections 6 and 7), under the Bill's lock: its payment history, its
 * status and the charge's state, in one transaction. A charge our side lost
 * is found by its reference, the Bill's id, and kept. A Bill left paid by the
 * apply queues its "payment confirmed" in that transaction. A Bill paid twice, or
 * money on a Bill that owes nothing, is reported after the commit. A Bill
 * whose Church was deleted is still applied: its refund is recorded on it.
 * Under the Church's lock taken first, a change to the Bill then settles the
 * Church in the same transaction (spec #1552, section 7): nothing overdue,
 * it is unlocked with the payment or not at all.
 */
export class PaymentApplier implements IPaymentApplier {
  private readonly provider: PaymentProviderName;
  private readonly chargeRepository: ChargeRepository;
  private readonly churchAccessRepository: PaymentApplierDependencies['churchAccessRepository'];
  private readonly billSettler: PaymentApplierDependencies['billSettler'];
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
    unitOfWork,
    errorReporter,
    moneyNotices,
  }: PaymentApplierDependencies) {
    this.provider = paymentProvider.provider;
    this.chargeRepository = chargeRepository;
    this.churchAccessRepository = churchAccessRepository;
    this.billSettler = billSettler;
    this.unitOfWork = unitOfWork;
    this.errorReporter = errorReporter;
    this.moneyNotices = moneyNotices;
  }

  async apply({ charge }: ApplyChargeInput): Promise<ApplyChargeOutcome> {
    const stored = await this.storedChargeOf({ charge });
    if (!stored) return 'not-ours';
    const repository = this.chargeRepository;
    const learntAt = now();
    const learntOn = today({ instant: learntAt, timeZone: PROVIDER_TIME_ZONE });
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
      const { state } = charge;
      if (state.status !== stored.state) {
        await repository.setChargeState({
          chargeId: stored.id,
          state: state.status,
          at: learntAt,
          tx,
        });
      }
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
          await repository.markBillPaid({ billId, paidOn, learntAt, tx });
        } else {
          await repository.reopenBill({ billId, at: learntAt, tx });
        }
      }
      // Paid then refunded before we learnt of either: the Bill isn't paid, so no notice.
      const last = payment.changes.at(-1);
      if (last?.kind === 'paid') {
        const { paidOn } = last;
        await this.moneyNotices.tellPaymentConfirmed({ billId, paidOn, tx });
      }
      // Its Church still the one locked above: a Church deleted since has nothing to unlock.
      if (
        payment.changes.length > 0 &&
        churchId &&
        bill.churchId === churchId
      ) {
        await this.billSettler.settle({ churchId, tx });
      }
      return { bill, anomalies: payment.anomalies };
    });
    if (!applied) return 'not-ours';
    const { bill, anomalies } = applied;
    for (const anomaly of anomalies) {
      const { billId } = bill;
      const chargeReference = stored.reference;
      this.errorReporter.report({
        error: new BillPaymentAnomalyError({
          anomaly,
          billId,
          chargeReference,
        }),
        churchId: bill.churchId ?? undefined,
        tags: { [BILL_TAG]: billId, [CHARGE_TAG]: chargeReference },
      });
    }
    return 'applied';
  }

  /** Our row of the charge, or the one our side lost, kept now by its reference. */
  private async storedChargeOf({
    charge,
  }: StoredChargeOfInput): Promise<StoredCharge | null> {
    const { provider } = this;
    const repository = this.chargeRepository;
    const { chargeId: reference, reference: billId } = charge;
    const kept = await repository.findCharge({ provider, reference });
    if (kept) return kept;
    if (!UUID.safeParse(billId).success) return null;
    return await this.unitOfWork.run(async (tx) => {
      const bill = await repository.lockBill({ billId, tx });
      if (!bill) return null;
      return await repository.saveCharge({
        billId,
        provider,
        reference,
        state: charge.state.status,
        createdAt: now(),
        tx,
      });
    });
  }
}
