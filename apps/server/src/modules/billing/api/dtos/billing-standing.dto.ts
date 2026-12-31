import { calendarDaySchema } from '@lunalabs/time';
import { z } from 'zod';

export const billingStandingResponseSchema = z.object({
  /** Oldest due day first; empty while no Bill is overdue. */
  overdueBills: z.array(
    z.object({
      billId: z.uuid(),
      /** The 1st of the month it covers. */
      month: calendarDaySchema,
      amountCentavos: z.number().int(),
      /** Vencimento. */
      dueOn: calendarDaySchema,
      /** Days since its Grace Period started: the due day, or the day a reopened Bill was learnt. */
      daysLate: z.number().int(),
      /** Aviso: the day it became overdue. */
      firstNoticeOn: calendarDaySchema,
      /** Seven days after its start; null when it would not come before the last notice. */
      reminderOn: calendarDaySchema.nullable(),
      /** Último aviso. */
      lastNoticeOn: calendarDaySchema,
      /** Só para consulta: the Church's paid Modules lock from its 00:00. */
      lockOn: calendarDaySchema,
    }),
  ),
  /** Overdue with no paid Module on: nothing would lock; false with nothing overdue. */
  nothingToLock: z.boolean(),
  /**
   * The 1st on which the locked Modules are turned off unless the Church pays:
   * this month's while its turn-off waits for a running time block; null with
   * nothing overdue.
   */
  lockedModulesOffOn: calendarDaySchema.nullable(),
});
