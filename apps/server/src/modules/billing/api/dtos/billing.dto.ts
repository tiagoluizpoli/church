import { calendarDaySchema, instantSchema } from '@lunalabs/time';
import { z } from 'zod';
import { withDefaultPageLimit } from '@/shared/api/dtos/page-limit.dto';

/** A year of Bills a page; a page is never asked larger than four years. */
export const BILLS_PAGE_SIZE = 12;
export const BILLS_MAX_PAGE_SIZE = 48;

const memberRangeSchema = z.object({
  from: z.number().int(),
  /** Null for the last Range, which has no upper boundary. */
  upTo: z.number().int().nullable(),
});

/** False: the page shows nothing about Service Invoices, no column and no text. */
const showsServiceInvoicesSchema = z.boolean();

export const billSchema = z.object({
  id: z.uuid(),
  /** The month's 1st, in the Church's time zone. */
  month: calendarDaySchema,
  issuedAt: instantSchema,
  dueOn: calendarDaySchema,
  totalCentavos: z.number().int(),
  /**
   * `open` (Em aberto), `overdue` (unpaid, past its due day), `paid`,
   * `nothing-to-pay` (R$ 0 or forgiven) or `no-payer` (unpaid, with no
   * Billing Profile at issue).
   */
  standing: z.enum(['open', 'overdue', 'paid', 'nothing-to-pay', 'no-payer']),
  /**
   * The day its payment counts, in the Church's time zone. Null for a Bill
   * that isn't paid, and for a paid one with no such day kept.
   */
  paidOn: calendarDaySchema.nullable(),
  /** What it was paid with; null while it isn't paid, or when unknown. */
  paidWith: z.enum(['pix', 'boleto', 'card']).nullable(),
  /** Why a forgiven Bill has nothing to pay; null for any other. */
  forgivenReason: z.enum(['below_minimum', 'waived']).nullable(),
  /** Pagar agora: unpaid, with a payable charge; never R$ 0 or forgiven. */
  canPay: z.boolean(),
  /** Paid, and `getBillReceipt` can ask the provider for its receipt. */
  canOpenReceipt: z.boolean(),
  /**
   * Its Service Invoice (nota fiscal): `issuing`, `ready`, `late` (refused, or
   * not authorised after 24 h) or `cancelled`. Null: it has none and none is
   * coming.
   */
  serviceInvoice: z
    .object({
      state: z.enum(['issuing', 'ready', 'late', 'cancelled']),
      /** Ready, and `getServiceInvoiceDownload` can ask for its PDF. */
      canDownload: z.boolean(),
    })
    .nullable(),
  lines: z.array(
    z.object({
      module: z.string(),
      kind: z.enum(['full', 'pro-rated']),
      firstDay: calendarDaySchema,
      lastDay: calendarDaySchema,
      days: z.number().int(),
      /** Per month, in whole reais. */
      unitPriceReais: z.number().int(),
      amountCentavos: z.number().int(),
    }),
  ),
});

export const billingResponseSchema = z.object({
  /** The deployment has no payment provider: no Bill can be paid or is overdue. */
  isBillingOff: z.boolean(),
  /** This month's Bill, in the Church's time zone; null without one. */
  currentBill: billSchema.nullable(),
  /** Every unpaid Bill of the Church, whatever its month, in one of the two. */
  billCounts: z.object({
    /** Unpaid and not overdue. */
    open: z.number().int().nonnegative(),
    /** By the same rule as the standing `overdue`. */
    overdue: z.number().int().nonnegative(),
  }),
  /** Pix or boleto each month, or Pix Automático while it is active. */
  paymentMethod: z.enum(['pix-or-boleto-monthly', 'pix-automatic']),
  /**
   * Pix Automático's state, null while the deployment's setting is off or it
   * has no payment provider:
   * not set up (never, cancelled, or a QR code nobody paid), pending its
   * first payment, active, or stopped (refused, or ended after it worked).
   */
  pixAutomatic: z
    .enum(['not-set-up', 'pending', 'active', 'stopped'])
    .nullable(),
  /** Member Range alerts, only while a paid Module is on. */
  alerts: z.array(
    z.discriminatedUnion('kind', [
      z.object({
        kind: z.literal('approaching'),
        /** The Range the count would move into. */
        nextRange: memberRangeSchema,
        /**
         * Each paid Module on whose price the next Range changes, per month
         * in whole reais, at the prices in effect on next month's 1st. Empty
         * under a Courtesy; a Module that is free now isn't in it.
         */
        modules: z.array(
          z.object({
            module: z.string(),
            priceReais: z.number().int(),
            nextPriceReais: z.number().int(),
          }),
        ),
      }),
      z.object({
        kind: z.literal('crossed'),
        memberRange: memberRangeSchema,
        /** Last month's Range. */
        previousRange: memberRangeSchema,
      }),
    ]),
  ),
  /** The Courtesy in force now: no Bill for a month it is in force on the 1st; null with none. */
  courtesy: z
    .object({
      /** Its last day, in the Church's time zone; null is open-ended. */
      until: calendarDaySchema.nullable(),
      /** Its ending notice went out, 30 days before its last day. */
      endingNoticeSent: z.boolean(),
    })
    .nullable(),
  showsServiceInvoices: showsServiceInvoicesSchema,
});

export const billStatusParamsSchema = z.object({
  billId: z.uuid(),
});

export const billStatusResponseSchema = z.object({
  status: z.enum(['unpaid', 'paid', 'nothing-to-pay', 'forgiven']),
});

export const listBillsQuerystringSchema = withDefaultPageLimit({
  querystring: z.object({
    /** The `nextCursor` of the page before. */
    cursor: calendarDaySchema.optional(),
  }),
  maxPageSize: BILLS_MAX_PAGE_SIZE,
  pageSize: BILLS_PAGE_SIZE,
});

export const billsPageResponseSchema = z.object({
  bills: z.array(billSchema),
  nextCursor: calendarDaySchema.optional(),
  showsServiceInvoices: showsServiceInvoicesSchema,
});
