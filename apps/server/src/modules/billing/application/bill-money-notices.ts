import { now } from '@lunalabs/time';
import type {
  BillIssuedFactsInput,
  BillingAddressOfInput,
  BillMoneyNoticesDependencies,
  EmailBillIssuedInput,
  EmailBillingAddressInput,
  IBillMoneyNotices,
  NeedsInvoiceLinkInput,
  OwedNoticeOfInput,
  OwnedBillNotice,
  SendPaymentConfirmedNoticeInput,
  SendWaitingPaymentConfirmedInput,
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
import { paymentConfirmedStepOf } from '../domain/services/invoice/payment-confirmed-step';
import { qualifiesForInvoice } from '../domain/services/invoice/qualifying-bill';
import type { ChurchRecipient } from '@/modules/core/domain/contracts/application/church-notifications';

/** See IBillMoneyNotices (spec #1551 section 9). */
export class BillMoneyNotices implements IBillMoneyNotices {
  private readonly repository: BillMoneyNoticesDependencies['billNoticeRepository'];
  private readonly audience: BillMoneyNoticesDependencies['billingAudienceRepository'];
  private readonly notifications: BillMoneyNoticesDependencies['notifications'];
  private readonly churchIdentity: BillMoneyNoticesDependencies['churchIdentity'];
  private readonly invoiceSettings: BillMoneyNoticesDependencies['invoiceSettings'];
  private readonly fallbackHours: number;

  constructor({
    billNoticeRepository,
    billingAudienceRepository,
    notifications,
    churchIdentity,
    invoiceSettings,
    policy,
  }: BillMoneyNoticesDependencies) {
    this.repository = billNoticeRepository;
    this.audience = billingAudienceRepository;
    this.notifications = notifications;
    this.churchIdentity = churchIdentity;
    this.invoiceSettings = invoiceSettings;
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
    learntAt,
    tx,
  }: TellPaymentConfirmedInput): Promise<void> {
    const bill = this.owedNoticeOf({
      bill: await this.repository.lockBillNotice({ billId, tx }),
    });
    if (!bill) return;
    const { status, totalCentavos } = bill;
    const { isOn, opensOn } = await this.invoiceSettings.read({ tx });
    const waits =
      isOn && qualifiesForInvoice({ status, totalCentavos, paidOn, opensOn });
    if (waits) {
      await this.repository.setPaymentConfirmedWait({
        billId,
        since: learntAt,
        tx,
      });
      return;
    }
    await this.sendPaymentConfirmed({
      bill,
      paidOn,
      step: 'no-invoice',
      link: null,
      tx,
    });
  }

  async needsInvoiceLink(input: NeedsInvoiceLinkInput): Promise<boolean> {
    const address = await this.billingAddressOf(input);
    return address !== null;
  }

  async sendWaitingPaymentConfirmed({
    billId,
    link,
    tx,
  }: SendWaitingPaymentConfirmedInput): Promise<void> {
    const bill = this.owedNoticeOf({
      bill: await this.repository.lockBillNotice({ billId, tx }),
    });
    if (!bill) return;
    const { isOn, opensOn } = await this.invoiceSettings.read({ tx });
    // Read after the lock: a refund, an invoice's answer or another server's
    // run is written under it.
    const waiting = await this.repository.findWaitingPaymentConfirmed({
      billId,
      opensOn: isOn ? opensOn : null,
      tx,
    });
    if (!waiting) return;
    const { invoice, paidOn } = waiting;
    const isLinkOfInvoice =
      link !== null && link.invoiceId === invoice?.providerInvoiceId;
    const { churchId, billingEmail } = bill;
    const address = await this.billingAddressOf({ churchId, billingEmail, tx });
    const step = paymentConfirmedStepOf({
      ...waiting,
      hasLink: isLinkOfInvoice || address === null,
      at: now(),
    });
    if (step === 'wait') return;
    await this.sendPaymentConfirmed({ bill, paidOn, step, link, tx });
    await this.repository.setPaymentConfirmedWait({ billId, since: null, tx });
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

  /** The bell and the billing email; only the email has the link. */
  private async sendPaymentConfirmed({
    bill,
    paidOn,
    step,
    link,
    tx,
  }: SendPaymentConfirmedNoticeInput): Promise<void> {
    const facts = {
      billId: bill.billId,
      month: bill.month,
      amountCentavos: bill.totalCentavos,
      paidOn,
      ...(step !== 'no-invoice' && { invoice: step }),
    };
    await this.notifications.enqueue({
      tx,
      kind: 'payment_confirmed',
      to: await this.contacts({ churchId: bill.churchId, tx }),
      data: facts,
    });
    await this.emailBillingAddress({
      bill,
      event: {
        ...facts,
        notice: 'payment-confirmed',
        ...(step === 'ready' && link && { invoiceUrl: link.url }),
      },
      tx,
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
   * The Billing Profile's email; null with none saved, or when it is an
   * Owner's or Finance member's.
   */
  private async billingAddressOf({
    churchId,
    billingEmail: email,
    tx,
  }: BillingAddressOfInput): Promise<string | null> {
    if (email === null) return null;
    const isContact = await this.audience.isBillingContactEmail({
      churchId,
      email,
      tx,
    });
    return isContact ? null : email;
  }

  /** The Transactional email to the Billing Profile's email (ADR-0008). */
  private async emailBillingAddress({
    bill,
    event,
    tx,
  }: EmailBillingAddressInput): Promise<void> {
    const { churchId, billingEmail } = bill;
    const to = await this.billingAddressOf({ churchId, billingEmail, tx });
    if (to === null) return;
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
