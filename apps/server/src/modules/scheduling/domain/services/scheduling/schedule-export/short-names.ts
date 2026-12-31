import type { FirstAndLastInput, ShortNamesInput } from './short-names.types';
import { normalizeSearch } from './text-normalizer';
import type { ScheduleExportRow } from '@/modules/scheduling/domain/contracts/infrastructure/schedule-export.repository';

/** First and last word; a name of one or two words stays as registered. */
function firstAndLast({ name }: FirstAndLastInput): string {
  const words = name.trim().split(/\s+/);
  return words.length > 2 ? `${words[0]} ${words.at(-1)}` : name;
}

/**
 * The rows with each Volunteer's first and last name, except Volunteers whose
 * short name reads the same as another Volunteer's anywhere in the rows: they
 * keep their full names.
 */
export function shortNames({ rows }: ShortNamesInput): ScheduleExportRow[] {
  const shortByRow = rows.map((row) => {
    if (!row.volunteerId || row.volunteerName === null) return null;
    const short = firstAndLast({ name: row.volunteerName });
    return { short, key: normalizeSearch({ value: short }) };
  });
  const volunteersByKey = new Map<string, Set<string>>();
  for (const [index, row] of rows.entries()) {
    const named = shortByRow[index];
    if (!named || !row.volunteerId) continue;
    const volunteers = volunteersByKey.get(named.key) ?? new Set<string>();
    volunteers.add(row.volunteerId);
    volunteersByKey.set(named.key, volunteers);
  }
  return rows.map((row, index) => {
    const named = shortByRow[index];
    if (!named) return row;
    const clashes = (volunteersByKey.get(named.key)?.size ?? 0) > 1;
    return clashes ? row : { ...row, volunteerName: named.short };
  });
}
