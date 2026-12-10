import type { ShortNamesInput } from './short-names.types';
import { normalizeSearch } from './text-normalizer';
import type { ScheduleExportRow } from '@/domain/contracts/infrastructure/schedule-export.repository';

/** First and last word; a name of one or two words stays as registered. */
function firstAndLast(name: string): string {
  const words = name.trim().split(/\s+/);
  return words.length > 2 ? `${words[0]} ${words.at(-1)}` : name;
}

/**
 * The rows with each Volunteer's first and last name, except Volunteers whose
 * short name reads the same as another Volunteer's anywhere in the rows: they
 * keep their full names.
 */
export function shortNames({ rows }: ShortNamesInput): ScheduleExportRow[] {
  const volunteersByKey = new Map<string, Set<string>>();
  for (const { volunteerId, volunteerName } of rows) {
    if (!volunteerId || volunteerName === null) continue;
    const key = normalizeSearch({ value: firstAndLast(volunteerName) });
    const volunteers = volunteersByKey.get(key) ?? new Set<string>();
    volunteers.add(volunteerId);
    volunteersByKey.set(key, volunteers);
  }
  return rows.map((row) => {
    if (!row.volunteerId || row.volunteerName === null) return row;
    const short = firstAndLast(row.volunteerName);
    const clashes =
      (volunteersByKey.get(normalizeSearch({ value: short }))?.size ?? 0) > 1;
    return clashes ? row : { ...row, volunteerName: short };
  });
}
