import type { ProposalCoverage } from '../../../utils/builder/assignment-proposal.utils';

export interface HowWeSuggestProps {
  heavyLoad: number;
  severeLoad: number;
  /** Only the tags this proposal actually shows get a legend entry. */
  showsOnlyOption: boolean;
  showsLoad: boolean;
}

export interface DayStripDay {
  day: string;
  /** Present when the proposal touches the day. */
  coverage?: ProposalCoverage;
  /** The board has the day but this ministry serves no shift on it. */
  noShifts: boolean;
}

export interface DayStripProps {
  days: DayStripDay[];
  /** Wrap (in the rail) instead of scrolling one row (in the header). */
  wrap?: boolean;
  onJump: (day: string) => void;
}
