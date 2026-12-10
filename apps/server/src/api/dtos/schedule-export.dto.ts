import { calendarDaySchema } from '@church/time';
import { z } from 'zod';
import { cycleIdSchema, ministryParamsSchema } from './id.dto';

const personSchema = z.object({
  /** Null for an empty spot, shown on a draft only. */
  name: z.string().nullable(),
  role: z.string(),
});

const sectorSchema = z.object({
  name: z.string(),
  paletteIndex: z.number().int(),
  people: z.array(personSchema),
});

const shiftSchema = z.object({
  label: z.string().nullable(),
  day: calendarDaySchema.nullable(),
  startTime: z.string(),
  endTime: z.string(),
  sectors: z.array(sectorSchema),
});

const timeBlockSchema = z.object({
  label: z.string().nullable(),
  cancelled: z.boolean(),
  shifts: z.array(shiftSchema),
});

const eventSchema = z.object({
  startDay: calendarDaySchema,
  endDay: calendarDaySchema,
  title: z.string(),
  cancelled: z.boolean(),
  timeBlocks: z.array(timeBlockSchema),
});

/** `list` without Event groups; else each `group` in order, then the `catchAll`. */
const groupSchema = z.object({
  kind: z.enum(['list', 'group', 'catchAll']),
  /** Null for the plain list and a catch-all keeping its default name. */
  name: z.string().nullable(),
  events: z.array(eventSchema),
});

const rangeSchema = z.object({
  from: calendarDaySchema,
  to: calendarDaySchema,
});

/** `all` unsplit; else the Event group (`group`, `catchAll`), week, Sector or Role a part holds. */
const partKindSchema = z.enum([
  'all',
  'group',
  'catchAll',
  'week',
  'sector',
  'role',
]);
const partStepKindSchema = partKindSchema.exclude(['all']);
/** What Separar cuts by: the catch-all is a group cut's leftover, never a choice. */
const splitBySchema = partStepKindSchema.exclude(['catchAll']);

/** One cut on a part's way down Separar's order. */
const partStepSchema = z.object({
  kind: partStepKindSchema,
  name: z.string().nullable(),
  week: rangeSchema.nullable(),
});

const partSchema = z.object({
  kind: partKindSchema,
  /** The group, Sector or Role name; null for `all`, a week and a default-named catch-all. */
  name: z.string().nullable(),
  /** A week part's Monday to Sunday, kept inside the range. */
  week: rangeSchema.nullable(),
  /** Every cut that made the part, in Separar's order; `kind`, `name` and `week` are the last one's. Empty unsplit. */
  path: z.array(partStepSchema),
  singleSector: z.string().nullable(),
  singleRole: z.string().nullable(),
  groups: z.array(groupSchema),
});

export const scheduleExportDataSchema = z.object({
  ministry: z.object({ name: z.string() }),
  cycle: z.object({
    name: z.string(),
    startDate: calendarDaySchema,
    endDate: calendarDaySchema,
  }),
  /** The inclusive days exported: the Cycle's span unless narrowed. */
  range: rangeSchema,
  isDraft: z.boolean(),
  hasUnsentChanges: z.boolean(),
  singleSector: z.string().nullable(),
  singleRole: z.string().nullable(),
  duplicateNames: z.array(z.array(z.string())),
  parts: z.array(partSchema),
});

/** Bytes sent as a Buffer, which skips serialization; a binary string in the contract. */
const binarySchema = z
  .custom<Buffer>((value) => Buffer.isBuffer(value))
  .meta({ type: 'string', format: 'binary' });

/** The file's bytes. */
export const scheduleExportFileSchema = binarySchema.describe(
  'The PDF or one PNG image',
);

/** One SVG page. */
export const scheduleExportPreviewSchema =
  binarySchema.describe('One SVG page');

/** Every route under `/export/ministries/:ministryId/cycles/:cycleId`. */
export const scheduleExportParamsSchema = ministryParamsSchema.extend({
  cycleId: cycleIdSchema,
});

const exportFormatSchema = z.enum(['pdf', 'png']);

/**
 * Inclusive Church-local days inside the Cycle (an Event belongs by its start
 * day) and Separar: `none` for one part, or comma-separated cuts in priority
 * order (`group,sector`): each part of a cut is cut again by the next.
 */
export const scheduleExportRangeQuerySchema = z.object({
  from: calendarDaySchema.optional(),
  to: calendarDaySchema.optional(),
  /**
   * `full` (default) or `short`: each person's first and last word, except
   * people who would read the same as someone else in the export.
   */
  names: z.enum(['full', 'short']).default('full'),
  split: z
    .string()
    .default('none')
    .transform((value) => (value === 'none' ? [] : value.split(',')))
    .pipe(
      z
        .array(splitBySchema)
        .refine((cuts) => new Set(cuts).size === cuts.length, {
          message: 'Each cut once.',
        }),
    ),
});

/**
 * How the images and the PDF's pages look: `columns` (Datas em colunas, the
 * default), `rows` (Datas em linhas) or `phone` (Cartões para celular).
 * `wall` is refused until it renders.
 */
const exportLayoutSchema = z
  .enum(['columns', 'rows', 'wall', 'phone'])
  .default('columns')
  .pipe(z.enum(['columns', 'rows', 'phone']));

/** 1-based; past the last page or image is 404. */
const exportPageSchema = z.coerce.number().int().min(1).default(1);
/** 1-based part of a split export's image; past the last part is 404. */
const partQuerySchema = z.coerce.number().int().min(1).default(1);

export const scheduleExportFileQuerySchema =
  scheduleExportRangeQuerySchema.extend({
    format: exportFormatSchema,
    layout: exportLayoutSchema,
    /** The image's part; the PDF holds every part. */
    part: partQuerySchema,
    /** 1-based image of the part; the PDF is one file. */
    page: exportPageSchema,
  });

export const scheduleExportPreviewQuerySchema =
  scheduleExportRangeQuerySchema.extend({
    /** The file this previews: the PDF's pages or the part's images. */
    format: exportFormatSchema,
    layout: exportLayoutSchema,
    /** The image's part; the PDF's pages run through every part. */
    part: partQuerySchema,
    page: exportPageSchema,
  });

export const scheduleExportCyclesQuerySchema = z.object({
  /** Words each found in the name, a date or a month covered, ignoring case and accents. */
  q: z.string().trim().max(100).optional(),
});

export const scheduleExportCyclesSchema = z.object({
  cycles: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      startDate: calendarDaySchema,
      endDate: calendarDaySchema,
      /** The Church's today falls inside it. */
      isCurrent: z.boolean(),
    }),
  ),
});

export type ScheduleExportParams = z.infer<typeof scheduleExportParamsSchema>;

export type ScheduleExportRangeQuery = z.infer<
  typeof scheduleExportRangeQuerySchema
>;
