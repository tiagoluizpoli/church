import { calendarDaySchema } from '@lunalabs/time';
import { z } from 'zod';

const MODULE_NAME_MAX_LENGTH = 64;
const MODULE_CHANGES_MAX = 20;

export const previewNextBillBodySchema = z.object({
  /** Switches not confirmed yet; none previews the Modules as they stand. */
  changes: z
    .array(
      z.object({
        module: z.string().min(1).max(MODULE_NAME_MAX_LENGTH),
        isOn: z.boolean(),
      }),
    )
    .max(MODULE_CHANGES_MAX)
    .refine(
      (changes) =>
        new Set(changes.map(({ module }) => module)).size === changes.length,
      { message: 'One change for each Module' },
    ),
});

export const nextBillResponseSchema = z.object({
  /** The 1st of the month it covers, in the Church's time zone. */
  issuedOn: calendarDaySchema,
  dueOn: calendarDaySchema,
  /** This month's highest member count so far, or a live count before the first. */
  memberCount: z.number().int(),
  /** The Member Range of that count, which prices every line. */
  memberRange: z.object({
    from: z.number().int(),
    /** Null for the last Range, which has no upper boundary. */
    upTo: z.number().int().nullable(),
  }),
  lines: z.array(
    z.object({
      module: z.string(),
      /** `full` for the month it covers, `pro-rated` for the rest of this one. */
      kind: z.enum(['full', 'pro-rated']),
      days: z.number().int(),
      /** Per month, in whole reais, as in effect on the issue date. */
      unitPriceReais: z.number().int(),
      /** Rounded half-up to the centavo, line by line. */
      amountCentavos: z.number().int(),
      /** O3: a locked Module's last day charged, the day before its Lock. */
      throughDay: calendarDaySchema.optional(),
    }),
  ),
  /**
   * Modules in their Trial on the 1st (no line, only when charging starts),
   * and locked Modules: no line for the month while still locked on the 1st.
   */
  notes: z.array(
    z.union([
      z.object({
        module: z.string(),
        chargeableFrom: calendarDaySchema,
        /** The issue date of the first Bill that charges it. */
        firstBillOn: calendarDaySchema,
      }),
      z.object({
        module: z.string(),
        /** Read-only now, or about to be: off on the 1st if still so. */
        locked: z.literal(true),
      }),
    ]),
  ),
  /**
   * The on Modules whose Trial still runs today, whenever it ends, even before
   * the 1st; none while a Courtesy is what makes them free.
   */
  runningTrials: z.array(
    z.object({
      module: z.string(),
      /** The last day at no charge. */
      lastDay: calendarDaySchema,
    }),
  ),
  totalCentavos: z.number().int(),
  /**
   * `courtesy`: that month gets no Bill, because a Courtesy is in force at its
   * first instant; no line, no note, nothing to pay. Left out for every other Bill.
   */
  noBillReason: z.enum(['courtesy']).optional(),
});
