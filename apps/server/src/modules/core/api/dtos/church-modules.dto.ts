import { calendarDaySchema, instantSchema } from '@lunalabs/time';
import { z } from 'zod';

/** Any name: one a Church can't turn on or off is refused, not invalid. */
const MODULE_NAME_MAX_LENGTH = 64;
const MODULE_CHANGES_MAX = 20;

const moduleNameSchema = z.string().min(1).max(MODULE_NAME_MAX_LENGTH);

export const churchModulesResponseSchema = z.object({
  /** The Modules a Church turns on or off. One that is always on isn't here. */
  modules: z.array(
    z.object({
      /** The prefix its permissions carry. */
      module: z.string(),
      isOn: z.boolean(),
      /** A turn-off waiting for a running time block; null with none. */
      turningOff: z
        .object({
          requestedAt: instantSchema,
          /** The latest time it applies, within about a minute. */
          latestAt: instantSchema,
        })
        .nullable(),
    }),
  ),
  /** Open Cycles that haven't ended, newest first. */
  openCycles: z.array(
    z.object({ name: z.string(), endDate: calendarDaySchema }),
  ),
});

export const churchModuleParamsSchema = z.object({ module: moduleNameSchema });

export const updateChurchModulesBodySchema = z.object({
  changes: z
    .array(z.object({ module: moduleNameSchema, isOn: z.boolean() }))
    .min(1)
    .max(MODULE_CHANGES_MAX)
    .refine(
      (changes) =>
        new Set(changes.map(({ module }) => module)).size === changes.length,
      { message: 'One change for each Module' },
    ),
});
