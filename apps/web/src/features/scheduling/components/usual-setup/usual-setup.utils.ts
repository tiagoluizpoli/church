import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { formatWeekdayOfIndex } from '@lunalabs/time';
import type {
  DescribeEntryInput,
  GridEntriesInput,
  HeadcountsInput,
  MovedTimeInput,
  ShiftSplitInput,
  WeekdayInput,
} from './usual-setup.utils.types';
import type { HeadcountGridValues } from '@/features/scheduling/components/headcount-grid/headcount-grid';
import { headcountGridKey } from '@/features/scheduling/components/headcount-grid/headcount-grid';
import type { SaveUsualSetupBlockBodyHeadcountsItem } from '@/infrastructure/api/churchAPI.schemas';
import { pluralMessage } from '@/shared/utils/plural';

export function shiftCountOf({ shiftSplit }: ShiftSplitInput): number {
  return shiftSplit.kind === 'equal'
    ? shiftSplit.count
    : shiftSplit.spans.length;
}

export { formatTimeRange } from '@/features/scheduling/components/shift-split-editor/shift-split.utils';

const MINUTES_PER_DAY = 1440;

/** `10:30` moved by minutes on the repeating 24h clock, back or forward. */
export function movedTimeOfDay({ time, minutes }: MovedTimeInput): string {
  const [hour = 0, minute = 0] = time.split(':').map(Number);
  const moved = hour * 60 + minute + minutes;
  const onClock =
    ((moved % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(Math.floor(onClock / 60))}:${pad(onClock % 60)}`;
}

const WEEKDAY_INDICES = [0, 1, 2, 3, 4, 5, 6] as const;

export function formatWeekday({ weekday }: WeekdayInput): string {
  const index = WEEKDAY_INDICES.find((candidate) => candidate === weekday);
  if (index === undefined) throw new RangeError(`Invalid weekday: ${weekday}`);
  return formatWeekdayOfIndex({
    index,
    locale: getLocale(),
  });
}

/** Not served, or the people needed across every Shift, after the Shift count when there are several. */
export function describeUsualSetupEntry({ entry }: DescribeEntryInput): string {
  if (!entry?.serves) return m.usual_setup_not_served();
  const shifts = shiftCountOf(entry);
  const people = entry.headcounts.reduce(
    (total, headcount) => total + headcount.peopleNeeded,
    0,
  );
  const peopleText = pluralMessage({
    count: people,
    one: m.usual_setup_people_short_one,
    other: () => m.usual_setup_people_short_other({ count: people }),
  });
  if (shifts === 1) return peopleText;
  return `${m.usual_setup_shift_count_other({ count: shifts })} · ${peopleText}`;
}

export function toGridValues({
  headcounts,
  shifts,
}: HeadcountsInput): HeadcountGridValues {
  return Object.fromEntries(
    headcounts.flatMap(({ shiftIndex, sectorId, roleId, peopleNeeded }) => {
      const shift = shifts[shiftIndex];
      return shift
        ? [
            [
              headcountGridKey({ shiftKey: shift.key, sectorId, roleId }),
              String(peopleNeeded),
            ],
          ]
        : [];
    }),
  );
}

/** Editor Shift keys back to the indexed persistence. */
export function toIndexedHeadcounts({
  entries,
  shifts,
}: GridEntriesInput): SaveUsualSetupBlockBodyHeadcountsItem[] {
  return entries.map(({ shiftKey, sectorId, roleId, peopleNeeded }) => ({
    shiftIndex: shifts.findIndex((shift) => shift.key === shiftKey),
    sectorId,
    roleId,
    peopleNeeded,
  }));
}
