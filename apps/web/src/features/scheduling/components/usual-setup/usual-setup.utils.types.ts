import type {
  HeadcountGridEntry,
  HeadcountGridShift,
} from '@/features/scheduling/components/headcount-grid/headcount-grid';
import type {
  ListUsualSetup200BlocksItem,
  ListUsualSetup200BlocksItemEntry,
} from '@/infrastructure/api/churchAPI.schemas';

export type UsualSetupBlock = ListUsualSetup200BlocksItem;

export type UsualSetupEntry = ListUsualSetup200BlocksItemEntry;

export type UsualSetupShiftSplit = UsualSetupEntry['shiftSplit'];

export interface ShiftSplitInput {
  shiftSplit: UsualSetupShiftSplit;
}

export interface WeekdayInput {
  weekday: number;
}

export interface DescribeEntryInput {
  entry?: UsualSetupEntry;
}

export interface HeadcountsInput {
  headcounts: UsualSetupEntry['headcounts'];
  /** The split's Shifts in chronological order; position is the saved index. */
  shifts: HeadcountGridShift[];
}

export interface GridEntriesInput {
  entries: HeadcountGridEntry[];
  shifts: HeadcountGridShift[];
}

export interface MovedTimeInput {
  /** `HH:mm`. */
  time: string;
  /** Negative goes back. */
  minutes: number;
}
