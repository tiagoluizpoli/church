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

const partSchema = z.object({
  /** `all` unsplit; else the Event group (`group`, `catchAll`), week, Sector or Role it holds. */
  kind: z.enum(['all', 'group', 'catchAll', 'week', 'sector', 'role']),
  /** The group, Sector or Role name; null for `all`, a week and a default-named catch-all. */
  name: z.string().nullable(),
  /** A week part's Monday to Sunday, kept inside the range. */
  week: rangeSchema.nullable(),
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
 * day) and Separar: one part, or one per Event group, Monday-to-Sunday week,
 * Sector or Role.
 */
export const scheduleExportRangeQuerySchema = z.object({
  from: calendarDaySchema.optional(),
  to: calendarDaySchema.optional(),
  split: z.enum(['none', 'group', 'week', 'sector', 'role']).default('none'),
});

/** `cards`: the card images (PNG only); `grid`: the table. The PDF is always the table. */
const exportLayoutSchema = z.enum(['grid', 'cards']).default('grid');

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
    /** 1-based image of the part: one per 1600 px cut of the cards, one for the table; the PDF is one file. */
    page: exportPageSchema,
  });

export const scheduleExportPreviewQuerySchema =
  scheduleExportRangeQuerySchema.extend({
    /** The file this previews: the A4 PDF pages, the table image or the card images. */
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
