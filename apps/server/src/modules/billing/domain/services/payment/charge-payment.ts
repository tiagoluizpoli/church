import type {
  BillPaymentChange,
  ChargePayment,
  ChargePaymentInput,
  HasKindInput,
  NewPayment,
  PaymentAnomaly,
  PaymentsOfChargeInput,
  RecordedPayment,
  StandsInput,
} from './charge-payment.types';

function paymentsOf({
  history,
  chargeId,
}: PaymentsOfChargeInput): RecordedPayment[] {
  return history.filter((payment) => payment.chargeId === chargeId);
}

function hasKind({ payments, kind }: HasKindInput): boolean {
  return payments.some((payment) => payment.kind === kind);
}

/** A charge's payment stands while it was paid and its money hasn't gone back. */
function stands({ payments }: StandsInput): boolean {
  const wasPaid =
    hasKind({ payments, kind: 'paid' }) ||
    hasKind({ payments, kind: 'paid-twice' });
  const undone =
    hasKind({ payments, kind: 'refunded' }) ||
    hasKind({ payments, kind: 'chargeback-lost' });
  return wasPaid && !undone;
}

/**
 * What a charge's state, as the provider reads it now, adds to its Bill's
 * payment history and does to the Bill (spec #1551 section 6, with Kit's
 * rules of #1789 and B6's of #1554). Applied again with the same state it
 * adds nothing: each charge is paid, refunded whole, charged back and lost
 * once, and a refund records only what returned since. A stored day is never
 * changed.
 * - Paid at the first paid state, on the day the payer paid. A second
 *   standing payment is "paid twice", recorded and reported.
 * - A whole refund or a lost chargeback reopens the Bill only when no other
 *   payment of it still stands (rule 1). A partial refund and a chargeback
 *   request are only recorded.
 * - Money learnt on a Bill that owes nothing (forgiven, or R$ 0) is recorded
 *   and reported, and never changes its status (rule 2).
 */
export function chargePaymentOf({
  billStatus,
  chargeId,
  amountCentavos,
  state,
  history,
  learntOn,
}: ChargePaymentInput): ChargePayment {
  const record: NewPayment[] = [];
  const changes: BillPaymentChange[] = [];
  const anomalies = new Set<PaymentAnomaly>();
  // Only a charge that was paid moves money.
  if (state.status === 'payable' || state.status === 'cancelled') {
    return { record, changes, anomalies: [] };
  }
  const owesNothing =
    billStatus === 'forgiven' || billStatus === 'nothing-to-pay';
  const mine = paymentsOf({ history, chargeId });
  const others = history.filter((payment) => payment.chargeId !== chargeId);
  const otherCharges = new Set(others.map((payment) => payment.chargeId));
  const otherStands = [...otherCharges].some((other) =>
    stands({ payments: paymentsOf({ history, chargeId: other }) }),
  );
  const add = (payment: NewPayment) => {
    record.push(payment);
    if (owesNothing) anomalies.add('forgiven-bill-payment');
  };

  const { paidOn } = state;
  const alreadyPaid =
    hasKind({ payments: mine, kind: 'paid' }) ||
    hasKind({ payments: mine, kind: 'paid-twice' });
  // This charge's payment is the Bill's own, not an extra one.
  let isTheBillsPayment = hasKind({ payments: mine, kind: 'paid' });
  if (!alreadyPaid) {
    if (otherStands && !owesNothing) {
      add({ kind: 'paid-twice', amountCentavos, happenedOn: paidOn });
      anomalies.add('paid-twice');
    } else {
      add({ kind: 'paid', amountCentavos, happenedOn: paidOn });
      isTheBillsPayment = true;
      if (!owesNothing) changes.push({ kind: 'paid', paidOn });
    }
  }

  let undone = false;
  if (state.status === 'refunded') {
    const returned = mine
      .filter(({ kind }) => kind === 'refunded' || kind === 'partial-refund')
      .reduce((sum, payment) => sum + payment.amountCentavos, 0);
    const since = state.refundedCents - returned;
    if (since > 0) {
      const happenedOn = state.refundedOn ?? learntOn;
      add({
        kind: state.whole ? 'refunded' : 'partial-refund',
        amountCentavos: since,
        happenedOn,
      });
      undone = state.whole;
    }
  }
  if (
    state.status === 'chargeback-requested' &&
    !hasKind({ payments: mine, kind: 'chargeback-requested' })
  ) {
    add({ kind: 'chargeback-requested', amountCentavos, happenedOn: learntOn });
  }
  if (
    state.status === 'chargeback-lost' &&
    !hasKind({ payments: mine, kind: 'chargeback-lost' })
  ) {
    add({ kind: 'chargeback-lost', amountCentavos, happenedOn: state.lostOn });
    undone = true;
  }
  if (undone && isTheBillsPayment && !otherStands && !owesNothing) {
    changes.push({ kind: 'reopened' });
  }
  return { record, changes, anomalies: [...anomalies] };
}
