import { type CalendarDay, parseCalendarDay } from '@lunalabs/time';
import type { StoredBillStatus } from '@/modules/billing/domain/services/bill/bill-standing.types';

const day = (value: string): CalendarDay => parseCalendarDay({ value });

/** Invoices are open from Monday 1 March 2027. */
export const INVOICES_FROM = day('2027-03-01');

export interface QualifyingBillCase {
  name: string;
  status: StoredBillStatus;
  forgivenReason?: 'below_minimum' | 'waived';
  totalCentavos: number;
  paidOn: CalendarDay | null;
  qualifies: boolean;
}

/**
 * Which Bills qualify for a Service Invoice (#1954). The rule and its SQL
 * condition both answer every one of these, so they can't drift apart.
 */
export const QUALIFYING_BILL_CASES: QualifyingBillCase[] = [
  {
    name: 'paid Friday 05/03',
    status: 'paid',
    totalCentavos: 9900,
    paidOn: day('2027-03-05'),
    qualifies: true,
  },
  {
    name: 'paid on the start date itself',
    status: 'paid',
    totalCentavos: 9900,
    paidOn: INVOICES_FROM,
    qualifies: true,
  },
  {
    name: 'paid Sunday 28/02, learnt Monday 01/03',
    status: 'paid',
    totalCentavos: 9900,
    paidOn: day('2027-02-28'),
    qualifies: false,
  },
  {
    name: 'paid late',
    status: 'paid',
    totalCentavos: 9900,
    paidOn: day('2027-06-30'),
    qualifies: true,
  },
  {
    name: 'R$ 0',
    status: 'nothing-to-pay',
    totalCentavos: 0,
    paidOn: null,
    qualifies: false,
  },
  {
    name: 'R$ 0, whatever its status says',
    status: 'paid',
    totalCentavos: 0,
    paidOn: day('2027-03-05'),
    qualifies: false,
  },
  {
    name: 'waived',
    status: 'forgiven',
    forgivenReason: 'waived',
    totalCentavos: 9900,
    paidOn: null,
    qualifies: false,
  },
  {
    name: 'below the minimum',
    status: 'forgiven',
    forgivenReason: 'below_minimum',
    totalCentavos: 330,
    paidOn: null,
    qualifies: false,
  },
  {
    name: 'refunded, so unpaid again with its old paid day',
    status: 'unpaid',
    totalCentavos: 9900,
    paidOn: day('2027-03-05'),
    qualifies: false,
  },
  {
    name: 'paid, refunded, then waived',
    status: 'forgiven',
    forgivenReason: 'waived',
    totalCentavos: 9900,
    paidOn: day('2027-03-05'),
    qualifies: false,
  },
  {
    name: 'not paid yet',
    status: 'unpaid',
    totalCentavos: 9900,
    paidOn: null,
    qualifies: false,
  },
  {
    name: 'paid with no paid day',
    status: 'paid',
    totalCentavos: 9900,
    paidOn: null,
    qualifies: false,
  },
];
