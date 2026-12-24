import { now } from '@lunalabs/time';
import type {
  BillIssuedFactsInput,
  BillMoneyNoticesDependencies,
  EmailBillIssuedInput,
  EmailBillingAddressInput,
  IBillMoneyNotices,
  OwedNoticeOfInput,
  OwnedBillNotice,
  TellBillIssuedInput,
  TellContactsInput,
  TellDebtStillOwedInput,
  TellGraceNoticeInput,
  TellPaymentAttemptFailedInput,
  TellPaymentConfirmedInput,
} from '../domain/contracts/application/bill-money-notices';
import {
  billIssuedStep,
  sendsMoneyNotices,
} from '../domain/services/bill/bill-issued-notice';
import type { ChurchRecipient } from '@/modules/core/domain/contracts/application/church-notifications';

/** See IBillMoneyNotices (spec #1551 section 9). */
export class BillMoneyNotices implements IBillMoneyNotices {
  private readonly repository: BillMoneyNoticesDependencies['billNoticeRepository'];
  private readonly audience: BillMoneyNoticesDependencies['billingAudienceRepository'];
  private readonly notifications: BillMoneyNoticesDependencies['notifications'];
  private readonly churchIdentity: BillMoneyNoticesDependencies['churchIdentity'];
  private readonly fallbackHours: number;

  constructor({
    billNoticeRepository,
    billingAudienceRepository,
    notifications,
    churchIdentity,
    policy,
  }: BillMoneyNoticesDependencies) {
    this.repository = billNoticeRepository;
    this.audience = billingAudienceRepository;
    this.notifications = notifications;
    this.churchIdentity = churchIdentity;
    this.fallbackHours = policy.billIssuedFallbackHours;
  }

  async tellBillIssued({ billId, tx }: TellBillIssuedInput): Promise<void> {
    const bill = await this.repository.lockBillNotice({ billId, tx });
    if (!bill || bill.churchId === null) return;
    const at = now();
    const { tell } = billIssuedStep({
      bill,
      at,
      fallbackHours: this.fallbackHours,
    });
    if (!tell) return;
    await this.notifications.enqueue({
      tx,
      kind: 'bill_issued',
      to: await this.contacts({ churchId: bill.churchId, tx }),
      data: { ...this.billIssuedFacts({ bill }), link: tell },
    });
    await this.repository.markIssuedTold({ billId, at, tx });
  }

  async emailBillIssued({
    billId,
    chargeReference,
    paymentUrl,
    tx,
  }: EmailBillIssuedInput): Promise<void> {
    const bill = await this.repository.lockBillNotice({ billId, tx });
    if (!bill || bill.churchId === null) return;
    const at = now();
    const { email } = billIssuedStep({
      bill,
      at,
      fallbackHours: this.fallbackHours,
    });
    // A charge replaced since its page was read: the next run reads the new one.
    if (!email || bill.chargeReference !== chargeReference) return;
    await this.emailBillingAddress({
      bill: { ...bill, churchId: bill.churchId },
      event: {
        ...this.billIssuedFacts({ bill }),
        notice: 'bill-issued',
        link: 'ready',
        paymentUrl,
        chargeReference,
      },
      tx,
    });
    // Marked when skipped too: the address is a member's, told by bell and email.
    await this.repository.markIssuedEmailed({ billId, at, tx });
  }

  async tellPaymentConfirmed({
    billId,
    paidOn,
    tx,
  }: TellPaymentConfirmedInput): Promise<void> {
    const bill = this.owedNoticeOf({
      bill: await this.repository.lockBillNotice({ billId, tx }),
    });
    if (!bill) return;
    const facts = {
      billId,
      month: bill.month,
      amountCentavos: bill.totalCentavos,
      paidOn,
    };
    await this.notifications.enqueue({
      tx,
      kind: 'payment_confirmed',
      to: await this.contacts({ churchId: bill.churchId, tx }),
      data: facts,
    });
    await this.emailBillingAddress({
      bill,
      event: { ...facts, notice: 'payment-confirmed' },
      tx,
    });
  }

  async tellPaymentAttemptFailed({
    billId,
    attemptedOn,
    nextAttemptOn,
    paymentUrl,
    tx,
  }: TellPaymentAttemptFailedInput): Promise<void> {
    const bill = this.owedNoticeOf({
      bill: await this.repository.lockBillNotice({ billId, tx }),
    });
    if (!bill || bill.status !== 'unpaid') return;
    const facts = {
      billId,
      amountCentavos: bill.totalCentavos,
      attemptedOn,
      nextAttemptOn,
    };
    await this.notifications.enqueue({
      tx,
      kind: 'payment_attempt_failed',
      to: await this.contacts({ churchId: bill.churchId, tx }),
      data: facts,
    });
    await this.emailBillingAddress({
      bill,
      event: {
        ...facts,
        notice: 'payment-attempt-failed',
        paymentUrl,
        chargeReference: bill.chargeReference,
      },
      tx,
    });
  }

  async tellGraceNotice({
    billId,
    notice,
    nothingToLock,
    hasPayer,
    tx,
  }: TellGraceNoticeInput): Promise<boolean> {
    const bill = this.owedNoticeOf({
      bill: await this.repository.lockBillNotice({ billId, tx }),
    });
    if (!bill || bill.status !== 'unpaid') return false;
    const to = await this.contacts({ churchId: bill.churchId, tx });
    const facts = {
      billId,
      month: bill.month,
      amountCentavos: bill.totalCentavos,
      nothingToLock,
      hasPayer,
    };
    if (notice.kind === 'reopened') {
      await this.notifications.enqueue({
        tx,
        kind: 'bill_reopened',
        to,
        data: facts,
      });
      return true;
    }
    const { stage, lockOn } = notice;
    const overdue = { ...facts, dueOn: bill.dueOn, stage, lockOn };
    await this.notifications.enqueue({
      tx,
      kind: 'bill_overdue',
      to,
      data: overdue,
    });
    await this.emailBillingAddress({
      bill,
      event: { ...overdue, notice: 'bill-overdue' },
      tx,
    });
    return true;
  }

  async tellDebtStillOwed({
    churchId,
    month,
    amountCentavos,
    hasPayer,
    tx,
  }: TellDebtStillOwedInput): Promise<void> {
    await this.notifications.enqueue({
      tx,
      kind: 'debt_still_owed',
      to: await this.contacts({ churchId, tx }),
      data: { month, amountCentavos, hasPayer },
    });
  }

  /** What every Bill issued says: the Bill, its month, amount and due day. */
  private billIssuedFacts({ bill }: BillIssuedFactsInput) {
    return {
      billId: bill.billId,
      month: bill.month,
      amountCentavos: bill.totalCentavos,
      dueOn: bill.dueOn,
    };
  }

  /** The Bill, when it may send money notices: a Church's (Q24), above R$ 0. */
  private owedNoticeOf({ bill }: OwedNoticeOfInput): OwnedBillNotice | null {
    if (!bill || !sendsMoneyNotices({ bill }) || bill.churchId === null) {
      return null;
    }
    return { ...bill, churchId: bill.churchId };
  }

  /** The Owner and everyone holding Finance, never Admins (#1305). */
  private async contacts({
    churchId,
    tx,
  }: TellContactsInput): Promise<ChurchRecipient[]> {
    const userIds = await this.audience.listBillingContacts({ churchId, tx });
    return userIds.map((userId) => ({ userId, churchId }));
  }

  /**
   * The Transactional email to the Billing Profile's email (ADR-0008),
   * skipped with none saved, or when it is an Owner's or Finance member's.
   */
  private async emailBillingAddress({
    bill,
    event,
    tx,
  }: EmailBillingAddressInput): Promise<void> {
    const { churchId, billingEmail: to } = bill;
    if (to === null) return;
    if (
      await this.audience.isBillingContactEmail({ churchId, email: to, tx })
    ) {
      return;
    }
    const { churchLogoUrl, churchAccent } = await this.churchIdentity.snapshot({
      churchId,
      tx,
    });
    await this.repository.enqueueTransactionalEmail({
      churchId,
      payload: { ...event, to, churchLogoUrl, churchAccent },
      tx,
    });
  }
}
