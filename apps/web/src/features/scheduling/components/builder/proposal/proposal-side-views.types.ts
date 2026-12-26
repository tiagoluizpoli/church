import type {
  ProposalDay,
  ProposalNeed,
  ProposalShift,
} from '../../../utils/builder/assignment-proposal.utils';
import type { GetAssignmentProposal200AdditionsItem } from '@/infrastructure/api/churchAPI.schemas';

export type Addition = GetAssignmentProposal200AdditionsItem;

export interface ProposalVolunteerGroup {
  volunteerId: string;
  name: string;
  additions: Addition[];
}

export interface SetIncludedInput {
  additions: readonly Addition[];
  include: boolean;
}

export interface DayPick {
  addition: Addition;
  shift: ProposalShift;
}

export interface DayPicks {
  day: string;
  picks: DayPick[];
}

export interface PicksByDayInput {
  additions: readonly Addition[];
  shifts: ReadonlyMap<string, ShiftPlace>;
}

export interface ShiftPlace {
  day: string;
  shift: ProposalShift;
}

export interface ProposalVolunteerTableProps {
  groups: ProposalVolunteerGroup[];
  /** Volunteer id → everything they would serve here, existing included. */
  totals: ReadonlyMap<string, number>;
  heavyLoad: number;
  severeLoad: number;
  days: ProposalDay[];
  excluded: ReadonlySet<string>;
  locked: boolean;
  timeZone: string;
  onSetIncluded: (input: SetIncludedInput) => void;
}

export interface OpenPlace {
  day: string;
  shift: ProposalShift;
  need: ProposalNeed;
  open: number;
  /** Of those, places the leader reopened by leaving a pick out. */
  reopened: number;
}

export interface OpenPlacesOfInput {
  days: ProposalDay[];
  excluded: ReadonlySet<string>;
}

export interface ProposalGapTableProps {
  days: ProposalDay[];
  excluded: ReadonlySet<string>;
  timeZone: string;
  onJumpToDay: (day: string) => void;
  onShowShifts: () => void;
}
