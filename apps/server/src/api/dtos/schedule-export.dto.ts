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

/** An Event's time block, or a cancelled Event as a whole: what a layout draws. */
const serviceSchema = z.object({
  startDay: calendarDaySchema,
  endDay: calendarDaySchema,
  title: z.string(),
  /** The whole export uses the title once: the service is named by it. */
  oneOff: z.boolean(),
  cancelled: z.boolean(),
  /** `HH:mm` of the block's first Shift; null when cancelled. */
  startTime: z.string().nullable(),
  /** `HH:mm` of the block's last Shift; null when cancelled. */
  endTime: z.string().nullable(),
  shifts: z.array(shiftSchema),
  /** Its Event group with `order=group`; null by date or without Event groups. */
  group: z
    .object({
      kind: z.enum(['group', 'catchAll']),
      /** As written; null for a catch-all keeping its default name. */
      name: z.string().nullable(),
    })
    .nullable(),
  /** The first service of its group's run in the part. */
  groupStart: z.boolean(),
});

/**
 * By date one plain `list`; with `order=group` each `group` in order, then
 * the `catchAll` (a `list` without Event groups).
 */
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
  /** The part's Events as the export orders them. */
  groups: z.array(groupSchema),
  /** The groups' services in the groups' order, by date and time inside each. */
  services: z.array(serviceSchema),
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

/** One SVG page and how many images the export makes. */
export const scheduleExportPreviewSchema = z.object({
  svg: z.string().describe('The page as an SVG document'),
  imageCount: z
    .number()
    .int()
    .min(1)
    .describe("The export's images: every part's, as many as the PDF's pages"),
});

/** Every route under `/export/ministries/:ministryId/cycles/:cycleId`. */
export const scheduleExportParamsSchema = ministryParamsSchema.extend({
  cycleId: cycleIdSchema,
});

const exportFormatSchema = z.enum(['pdf', 'png']);

/** Separar's levels: a cut, and each of its parts cut once more. */
const MAX_SPLIT_CUTS = 2;

/**
 * Inclusive Church-local days inside the Cycle (an Event belongs by its start
 * day), Separar: `none` for one part, or up to two comma-separated cuts in
 * priority order (`group,sector`): each part of the first is cut again by the
 * second, and Ordenar inside each part.
 */
const rangeQueryFields = z.object({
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
        .max(MAX_SPLIT_CUTS)
        .refine((cuts) => new Set(cuts).size === cuts.length, {
          message: 'Each cut once.',
        }),
    ),
  /**
   * `date` (default): each part's services in date and time order. `group`:
   * group by group in the Ministry's order, the catch-all last, by date
   * inside each; never with a `group` cut in `split`.
   */
  order: z.enum(['date', 'group']).default('date'),
});

type RangeQueryFields = z.infer<typeof rangeQueryFields>;

/** Ordenar por grupo changes nothing on parts already cut by group. */
function orderAgreesWithSplit({ order, split }: RangeQueryFields): boolean {
  return order !== 'group' || !split.includes('group');
}
const ORDER_REFUSAL = {
  message: 'order=group needs no group cut.',
  path: ['order'],
};

export const scheduleExportRangeQuerySchema = rangeQueryFields.refine(
  orderAgreesWithSplit,
  ORDER_REFUSAL,
);

/**
 * How the images and the PDF's pages look: `columns` (Datas em colunas, the
 * default), `rows` (Datas em linhas), `wall` (Mural de cartões) or `phone`
 * (Cartões para celular).
 */
const exportLayoutSchema = z
  .enum(['columns', 'rows', 'wall', 'phone'])
  .default('columns');

/** 1-based; past the last page or image is 404. */
const exportPageSchema = z.coerce.number().int().min(1).default(1);
/**
 * What one export is once split: `export` (Uma exportação, the default) is
 * every part, each starting a fresh image, the images numbered through the
 * whole export; `part` (Uma por parte) is the 1-based `part` alone, with its
 * own images, PDF and name.
 */
const exportPerSchema = z.enum(['export', 'part']).default('export');
/** 1-based part with `per=part`; the single export is its one part. Past the last is 404. */
const partQuerySchema = z.coerce.number().int().min(1).default(1);

export const scheduleExportFileQuerySchema = rangeQueryFields
  .extend({
    format: exportFormatSchema,
    layout: exportLayoutSchema,
    per: exportPerSchema,
    part: partQuerySchema,
    /** 1-based image of the export or, with `per=part`, of its part; the PDF is one file. */
    page: exportPageSchema,
  })
  .refine(orderAgreesWithSplit, ORDER_REFUSAL);

export const scheduleExportPreviewQuerySchema = rangeQueryFields
  .extend({
    /** The file this previews: its pages are the same images either way. */
    format: exportFormatSchema,
    layout: exportLayoutSchema,
    per: exportPerSchema,
    part: partQuerySchema,
    page: exportPageSchema,
  })
  .refine(orderAgreesWithSplit, ORDER_REFUSAL);

export type ScheduleExportParams = z.infer<typeof scheduleExportParamsSchema>;

export type ScheduleExportPer = z.infer<typeof exportPerSchema>;

export type ScheduleExportRangeQuery = z.infer<
  typeof scheduleExportRangeQuerySchema
>;
