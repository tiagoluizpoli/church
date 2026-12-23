import type { AppConfig } from '@church/app-config';
import type { CalendarDay } from '@lunalabs/time';
import type {
  BillingNotificationRequestSchemas,
  OVERDUE_NOTICE_STAGES,
} from '../../billing-notification-kinds';
import type { BillingTransactionalPayload } from '../../billing-transactional-email';
import type {
  BillNotice,
  BillNoticeRepository,
} from '@/modules/billing/domain/contracts/infrastructure/bill-notice.repository';
import type { BillingAudienceRepository } from '@/modules/billing/domain/contracts/infrastructure/billing-audience.repository';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { ChurchIdentitySnapshotter } from '@/modules/core/domain/contracts/application/church-identity-snapshotter';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface TellBillIssuedInput {
  billId: string;
  tx: TransactionContext;
}

export interface EmailBillIssuedInput {
  billId: string;
  /** The payable charge whose page was read; nothing goes if it was replaced since. */
  chargeReference: string;
  /** That charge's provider page, read before the transaction; null where it has none. */
  paymentUrl: string | null;
  tx: TransactionContext;
}

export interface TellPaymentConfirmedInput {
  billId: string;
  /** The day the payer paid. */
  paidOn: CalendarDay;
  /** The applier's transaction, which holds the Bill's lock. */
  tx: TransactionContext;
}

export interface TellPaymentAttemptFailedInput {
  billId: string;
  attemptedOn: CalendarDay;
  /** The next attempt's day; null when none is left. */
  nextAttemptOn: CalendarDay | null;
  /**
   * The provider page of the charge to pay now; null with none. Only the
   * Transactional email shows it: its reader may have no login.
   */
  paymentUrl: string | null;
  /** The caller's transaction: the notices commit with the failed attempt. */
  tx: TransactionContext;
}

/** A Grace Period notice about one Bill (spec #1552, section 11). */
export type GraceNotice =
  | {
      kind: 'overdue';
      stage: (typeof OVERDUE_NOTICE_STAGES)[number];
      /** The Lock date the last notice names; null otherwise and with nothing to lock. */
      lockOn: CalendarDay | null;
    }
  /** A whole refund or a lost chargeback: the reopened Bill's first notice. */
  | { kind: 'reopened' };

export interface TellGraceNoticeInput {
  billId: string;
  notice: GraceNotice;
  /** No paid Module is on: the notice threatens no Lock. */
  nothingToLock: boolean;
  /** False without a payer: the notice asks for the Dados de cobrança. */
  hasPayer: boolean;
  /** The job's transaction, which holds the Church's lock and writes the timeline. */
  tx: TransactionContext;
}

export interface TellDebtStillOwedInput {
  churchId: ChurchId;
  /** The month whose 1st it goes on. */
  month: CalendarDay;
  /** What the Church's overdue Bills add up to. */
  amountCentavos: number;
  /** Every overdue Bill has a payer; false asks for the Dados de cobrança. */
  hasPayer: boolean;
  tx: TransactionContext;
}

/**
 * The money-event Notifications and Transactional emails (spec #1551 section
 * 9). Each queues in the caller's transaction, to the Owner and Finance, never
 * Admins, and to the Billing Profile's email unless that is an Owner's or a
 * Finance member's. A R$ 0 or forgiven Bill, or one with no Church (Q24),
 * sends nothing.
 */
export interface IBillMoneyNotices {
  /**
   * Bill issued to the Owner and Finance, as far as it is owed now; once per
   * Bill. Needs no provider call, so a provider that is down delays nobody.
   */
  tellBillIssued(input: TellBillIssuedInput): Promise<void>;
  /**
   * Bill issued's Transactional email, with the payable charge's page; once
   * per Bill, and only while that charge is still the payable one.
   */
  emailBillIssued(input: EmailBillIssuedInput): Promise<void>;
  /** Payment confirmed: once per Bill becoming paid. */
  tellPaymentConfirmed(input: TellPaymentConfirmedInput): Promise<void>;
  /** Payment attempt failed, for a still unpaid Bill (#1792's Pix Automático). */
  tellPaymentAttemptFailed(input: TellPaymentAttemptFailedInput): Promise<void>;
  /**
   * A Grace Period notice, decided again under the Bill's lock: false, and
   * nothing sent, once it was paid, forgiven or its Church deleted since the
   * caller's read. The overdue notices also go to the billing email; a
   * reopened Bill's only to the Owner and Finance.
   */
  tellGraceNotice(input: TellGraceNoticeInput): Promise<boolean>;
  /** The 1st's debt reminder, to the Owner and Finance only. */
  tellDebtStillOwed(input: TellDebtStillOwedInput): Promise<void>;
}

export interface BillMoneyNoticesDependencies {
  billNoticeRepository: BillNoticeRepository;
  billingAudienceRepository: Pick<
    BillingAudienceRepository,
    'listBillingContacts' | 'isBillingContactEmail'
  >;
  notifications: IChurchNotifications<BillingNotificationRequestSchemas>;
  churchIdentity: ChurchIdentitySnapshotter;
  policy: Pick<AppConfig['billing'], 'billIssuedFallbackHours'>;
}

export interface TellContactsInput {
  churchId: ChurchId;
  tx: TransactionContext;
}

/** A notice's facts for the billing email, before its address and identity. */
export type TransactionalFacts<P = BillingTransactionalPayload> =
  P extends unknown ? Omit<P, 'to' | 'churchLogoUrl' | 'churchAccent'> : never;

/** A Bill that still has its Church. */
export type OwnedBillNotice = BillNotice & { churchId: ChurchId };

export interface BillIssuedFactsInput {
  bill: BillNotice;
}

export interface OwedNoticeOfInput {
  bill: BillNotice | null;
}

export interface EmailBillingAddressInput {
  bill: OwnedBillNotice;
  event: TransactionalFacts;
  tx: TransactionContext;
}
