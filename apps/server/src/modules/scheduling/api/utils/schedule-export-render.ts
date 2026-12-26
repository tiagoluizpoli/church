import { exportFileName } from '@church/domain-rules/export-file-name';
import { exportPartPlaces } from '@church/domain-rules/schedule-export-per';
import {
  type ExportPartStepFacts,
  type ExportPartWording,
  exportDayRange,
  exportPartName,
  exportTimeParts,
} from '@church/domain-rules/schedule-export-wording';
import { m } from '@church/i18n/messages';
import {
  type CalendarDay,
  formatDayLabel,
  formatDaySpanShort,
  parseCalendarDay,
} from '@lunalabs/time';
import type {
  AttachmentDispositionInput,
  ScheduleExportFileNameInput,
  ScheduleExportPartNameInput,
  ScheduleExportPartText,
  ScheduleExportPartTextInput,
  ScheduleExportRenderPayload,
  ScheduleExportRenderPayloadInput,
  ScheduleExportStepsNameInput,
  ScheduleExportText,
} from './schedule-export-render.types';
import { stripAccents } from '@/modules/scheduling/domain/services/scheduling/schedule-export/text-normalizer';

/**
 * A part's name in the locale: the group, Sector or Role as written, "Semana
 * 02–08 mar", the catch-all's default name; null for the unsplit export.
 */
export function scheduleExportPartName({
  part,
  locale,
}: ScheduleExportPartNameInput): string | null {
  return exportPartName({ part, wording: wordingFor(locale) });
}

function wordingFor(
  locale: ScheduleExportPartNameInput['locale'],
): ExportPartWording {
  return {
    week: ({ from, to }) => {
      const span = formatDaySpanShort({
        from: parseCalendarDay({ value: from }),
        to: parseCalendarDay({ value: to }),
        locale,
      });
      return m.export_part_week({ span }, { locale });
    },
    catchAll: () => m.export_catch_all_default({}, { locale }),
  };
}

/** Some of a part's cuts named as its name would be ("Kids · Domingos"); null for none. */
export function scheduleExportStepsName({
  steps,
  locale,
}: ScheduleExportStepsNameInput): string | null {
  return steps.length === 0
    ? null
    : exportPartName({
        part: {
          kind: 'all',
          name: null,
          week: null,
          path: steps as ExportPartStepFacts[],
        },
        wording: wordingFor(locale),
      });
}

function partText({
  part,
  locale,
  place,
}: ScheduleExportPartTextInput): ScheduleExportPartText {
  const { singleRole: role, singleSector: sector } = part;
  return {
    name: scheduleExportPartName({ part, locale }),
    header: scheduleExportStepsName({ steps: place.header, locale }),
    label: scheduleExportStepsName({ steps: place.label, locale }),
    fresh: place.fresh,
    single:
      role && sector
        ? m.export_single_role_and_sector({ role, sector }, { locale })
        : role
          ? m.export_single_role({ role }, { locale })
          : sector
            ? m.export_single_sector({ sector }, { locale })
            : null,
  };
}

function exportText({
  data,
  locale,
  per,
}: ScheduleExportRenderPayloadInput): ScheduleExportText {
  const places = exportPartPlaces({ parts: data.parts, per });
  return {
    kicker: m.export_schedule_kicker({}, { locale }),
    range: exportDayRange(data.range),
    parts: data.parts.map((part, i) =>
      partText({
        part,
        locale,
        place: places[i] as ScheduleExportPartTextInput['place'],
      }),
    ),
    draft: m.export_draft({}, { locale }),
    cancelled: m.export_block_cancelled({}, { locale }),
    emptySpot: m.export_empty_spot({}, { locale }),
    deletedAccount: m.person_deleted_account({}, { locale }),
    continued: m.export_continued({}, { locale }),
    continuesNextColumn: m.export_continues_next_column({}, { locale }),
    continuesNextImage: m.export_continues_next_image({}, { locale }),
    catchAll: m.export_catch_all_default({}, { locale }),
    columns: {
      date: m.export_column_date({}, { locale }),
      event: m.export_column_event({}, { locale }),
      time: m.export_column_time({}, { locale }),
      sector: m.export_column_sector({}, { locale }),
      people: m.export_column_people({}, { locale }),
    },
  };
}

/** The data with its fixed text and its days and times worded in the locale. */
export function scheduleExportRenderPayload(
  input: ScheduleExportRenderPayloadInput,
): ScheduleExportRenderPayload {
  const { data, locale } = input;
  const dayList: CalendarDay[] = [];
  const times: Record<string, string> = {};
  const events = data.parts.flatMap((part) =>
    part.groups.flatMap((group) => group.events),
  );
  for (const event of events) {
    dayList.push(event.startDay, event.endDay);
    for (const shift of event.timeBlocks.flatMap((block) => block.shifts)) {
      if (shift.day) dayList.push(shift.day);
      for (const time of [shift.startTime, shift.endTime]) {
        times[time] = m.export_time(exportTimeParts({ time }), { locale });
      }
    }
  }
  const days = Object.fromEntries(
    dayList.map((day) => [day, formatDayLabel({ day, locale })]),
  );
  return { data, text: exportText(input), days, times };
}

/**
 * `Escala - <Ministry> - <Cycle>`, plus ` - Rascunho` on a draft,
 * ` - <part>` for one part of a split and then the given suffixes, without
 * characters file systems refuse.
 */
export function scheduleExportFileName({
  data,
  locale,
  path = [],
  suffixes = [],
}: ScheduleExportFileNameInput): string {
  const name = m.export_file_name(
    { ministry: data.ministry.name, cycle: data.cycle.name },
    { locale },
  );
  const partName = scheduleExportStepsName({ steps: path, locale });
  return exportFileName({
    name,
    suffixes: [
      ...(data.isDraft ? [m.export_draft({}, { locale })] : []),
      ...(partName ? [partName] : []),
      ...suffixes,
    ],
  });
}

/** An attachment header: an ASCII `filename` fallback and the UTF-8 `filename*`. */
export function attachmentDisposition({
  name,
}: AttachmentDispositionInput): string {
  const ascii = stripAccents({ value: name }).replace(/[^\x20-\x7e]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}
