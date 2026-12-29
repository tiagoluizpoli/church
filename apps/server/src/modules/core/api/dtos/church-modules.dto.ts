import { calendarDaySchema, instantSchema } from '@lunalabs/time';
import { z } from 'zod';

/** Any name: one a Church can't turn on or off is refused, not invalid. */
const MODULE_NAME_MAX_LENGTH = 64;
const MODULE_CHANGES_MAX = 20;
const TERMS_VERSION_MAX_LENGTH = 32;

const moduleNameSchema = z.string().min(1).max(MODULE_NAME_MAX_LENGTH);

/** A Member Range by the members it holds. */
const memberRangeSchema = z.object({
  from: z.number().int(),
  /** Null for the last Range, which has no upper boundary. */
  upTo: z.number().int().nullable(),
});

export const churchModulesResponseSchema = z.object({
  /** This month's highest member count, or a live count before its first. */
  memberCount: z.number().int(),
  /** The Member Range the count falls in. */
  memberRange: memberRangeSchema,
  /** The Modules a Church turns on or off. One that is always on isn't here. */
  modules: z.array(
    z.object({
      /** The prefix its permissions carry. */
      module: z.string(),
      isOn: z.boolean(),
      /**
       * A turn-off waiting for the month's end or a running time block; null
       * with none.
       */
      turningOff: z
        .object({
          /** `requested` by the Owner or an Admin; `automatic`, never cancelled here. */
          kind: z.enum(['requested', 'automatic']),
          requestedAt: instantSchema,
          /** The earliest it applies: the month's end once it costs money. */
          appliesNotBefore: instantSchema,
          /**
           * The latest time it applies, within about a minute: planned as its
           * earliest plus the cap until the first run that finds it due.
           */
          latestAt: instantSchema,
        })
        .nullable(),
      /** On, but read-only: every change of it is refused. */
      locked: z.boolean(),
      /** A Lock waits for a running time block. */
      lockWaiting: z.boolean(),
      /**
       * Its price per month for the Church's Member Range, in whole reais, tax
       * included; null with no price in effect, and then it can't be turned on.
       */
      listPriceReais: z.number().int().nullable(),
      /**
       * Its price per month at every Member Range, smallest first; null where
       * none is in effect. A price announced for later isn't here.
       */
      rangePrices: z.array(
        memberRangeSchema.extend({ priceReais: z.number().int().nullable() }),
      ),
      /**
       * Its Trial, from its first turn-on; null before it. The last day is in
       * the Church's time zone. It never starts again.
       */
      trial: z
        .object({ startedAt: instantSchema, lastDay: calendarDaySchema })
        .nullable(),
      /** The day it costs money from, in the Church's time zone; null with no Trial. */
      chargeableFrom: calendarDaySchema.nullable(),
      /**
       * Its data while it is off (spec #1555); null for a Module with no
       * retention share, whose data is never counted or deleted, and for one
       * never turned on.
       */
      dataRetention: z
        .object({
          /** How many months off before its data is deleted. */
          periodMonths: z.number().int(),
          /**
           * The day its data is deleted if it stays off, in the Church's time
           * zone, by the deletion's own rule; it stays all of the day before.
           * Null while on, while a turn-off waits, and once deleted.
           */
          deletionOn: calendarDaySchema.nullable(),
          /**
           * The deletion day the Owner was told, in the Church's time zone, once
           * the first warning reached them; null before, and once a longer period
           * moved the day.
           */
          toldDeletionOn: calendarDaySchema.nullable(),
          /** The day its data was deleted, in this time off; null if it wasn't. */
          deletedOn: calendarDaySchema.nullable(),
        })
        .nullable(),
      /**
       * It costs nothing for now: to its last day, in the Church's time zone,
       * or with no end set (null). Null when it is charged as usual. No amount.
       */
      free: z.object({ lastDay: calendarDaySchema.nullable() }).nullable(),
    }),
  ),
  /** Open Cycles that haven't ended, newest first. */
  openCycles: z.array(
    z.object({ name: z.string(), endDate: calendarDaySchema }),
  ),
  /** The Terms of Use in effect; null with none, and then no paid Module turns on. */
  terms: z
    .object({
      /** Its text is the Terms page of this version. */
      version: z.string(),
      isAccepted: z.boolean(),
      /** Whether the caller may accept them: only the Owner. */
      mayAccept: z.boolean(),
      /** The next version, announced ahead of the day it takes effect; null with none. */
      announced: z
        .object({ version: z.string(), effectiveFrom: instantSchema })
        .nullable(),
    })
    .nullable(),
  /** No Module may be turned on now, whatever its Terms and price; it names no reason. */
  turnOnBlocked: z.boolean(),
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
  /** The Terms version the Owner accepts with the changes. */
  acceptedTermsVersion: z
    .string()
    .min(1)
    .max(TERMS_VERSION_MAX_LENGTH)
    .optional(),
});
