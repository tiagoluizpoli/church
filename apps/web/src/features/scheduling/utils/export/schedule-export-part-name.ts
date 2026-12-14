import { exportFiles } from '@church/domain-rules/schedule-export-per';
import { exportPartName as sharedExportPartName } from '@church/domain-rules/schedule-export-wording';
import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { formatDaySpanShort, parseCalendarDay } from '@lunalabs/time';
import type {
  ExportFileGroupsInput,
  ExportPartNameInput,
} from '@/features/scheduling/utils/export/schedule-export-part-name.types';

/**
 * A split part's name as the server words it: the group, Sector or Role as
 * written, "Semana 02–08 mar", the catch-all's default name; null unsplit.
 */
export function exportPartName({ part }: ExportPartNameInput): string | null {
  return sharedExportPartName({
    part,
    wording: {
      week: ({ from, to }) => {
        const span = formatDaySpanShort({
          from: parseCalendarDay({ value: from }),
          to: parseCalendarDay({ value: to }),
          locale: getLocale(),
        });
        return m.export_part_week({ span });
      },
      catchAll: () => m.export_catch_all_default(),
    },
  });
}

/**
 * The files Por arquivo makes, each with its parts and named after its Por
 * arquivo cuts ("Kids"), else after its place ("Parte 1 de 3").
 */
export function exportFileGroups({ parts, per }: ExportFileGroupsInput) {
  const files = exportFiles({ parts, per });
  return files.map((file, index) => ({
    parts: file.parts,
    name:
      exportPartName({
        part: { kind: 'all', name: null, week: null, path: file.path },
      }) ??
      m.export_part_position({
        part: String(index + 1),
        count: String(files.length),
      }),
  }));
}
