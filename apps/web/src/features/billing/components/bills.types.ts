import type { ReactNode } from 'react';
import type {
  GetBilling200,
  ListBills200,
  PreviewNextBill200,
} from '@/infrastructure/api/churchAPI.schemas';

/** A Church's Bill as `getBilling` and `listBills` answer it. */
export type ChurchBill = ListBills200['bills'][number];

export type BillStanding = ChurchBill['standing'];

/** A Member Range alert of `getBilling`. */
export type RangeAlert = GetBilling200['alerts'][number];

export interface BillStandingBadgeProps {
  bill: Pick<ChurchBill, 'standing' | 'paidOn' | 'forgivenReason'>;
}

export interface BillPanelProps {
  /** A Module's name on screen. */
  nameOf: (module: string) => string;
}

export interface CurrentBillPanelProps extends BillPanelProps {
  bill: ChurchBill | null;
  /** Unpaid Bills of any month: with one, there is something to pay after all. */
  hasUnpaidBills: boolean;
  /** No payment is ever prepared then (#1912). */
  isBillingOff: boolean;
  /** Automatic Pix is on: the Bill's charge is Pix alone. */
  isPixAutomatic: boolean;
  /** Nobody to charge yet: the billing details come first. */
  lacksPayer: boolean;
  /** False: nothing about Service Invoices, not a word. */
  showsServiceInvoices: boolean;
}

/** The next Bill's date and amount, or when charging starts. */
export type NextChargeInput = PreviewNextBill200;

export interface BillDatesProps {
  bill: Pick<
    ChurchBill,
    'month' | 'issuedAt' | 'dueOn' | 'standing' | 'paidWith'
  >;
  /** The month first, where no heading names it. */
  showsMonth?: boolean;
}

export interface BillPartsProps extends BillPanelProps {
  bill: Pick<ChurchBill, 'lines' | 'totalCentavos' | 'forgivenReason'>;
  /** False where the total already leads the panel. */
  showsTotal?: boolean;
}

export interface PastBillWindowProps extends BillPanelProps {
  bill: ChurchBill;
  /** The Bill stays while the window closes. */
  isOpen: boolean;
  showsServiceInvoices: boolean;
  /** Pagar agora was pressed. */
  onPay: () => void;
  onClose: () => void;
}

export interface BillHelpProps {
  /** The Bill's month, for the message's subject. */
  month: string;
}

/** The past Bill last opened from its eye. */
export interface ViewedBill {
  bill: ChurchBill;
  isOpen: boolean;
}

export interface BillInvoiceProps {
  bill: Pick<ChurchBill, 'id' | 'month' | 'serviceInvoice'>;
  /** The table's column: a word per state, on the row's one line. */
  compact?: boolean;
}

export interface BillReceiptProps {
  bill: Pick<ChurchBill, 'id' | 'month'>;
}

export interface BillActionsProps {
  bill: ChurchBill;
}

export interface PayBillActionsProps
  extends BillActionsProps,
    Pick<CurrentBillPanelProps, 'isPixAutomatic'> {}

export interface PayNowDialogProps {
  bill: Pick<ChurchBill, 'id' | 'month' | 'dueOn' | 'totalCentavos'>;
  /** Paid, most likely: codes that can't be read again are not shown. */
  noLongerOverdue?: boolean;
  onClose: () => void;
}

export interface PaymentConfirmedProps {
  isPaid: boolean;
  bill: BillReceiptProps['bill'];
  onClose: () => void;
}

export interface RangeAlertsProps {
  alerts: RangeAlert[];
  /** A Module's name on screen. */
  nameOf: (module: string) => string;
}

export interface CourtesyEndingAlertProps {
  /** The Courtesy's last day. */
  until: string;
}

export interface BillPastDueInput {
  dueOn: string;
  timeZone: string;
}

export interface BillLineTextInput {
  line: ChurchBill['lines'][number];
}

export interface TitledPanelProps {
  title: string;
  children: ReactNode;
}
