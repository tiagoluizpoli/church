import type {
  ProposalCoverage,
  ProposalDay,
  ProposalExistingAssignee,
  ProposalNeed,
  ProposalShift,
} from '../../../utils/builder/assignment-proposal.utils.types';
import type { GetAssignmentProposal200AdditionsItem } from '@/infrastructure/api/churchAPI.schemas';

export type Addition = GetAssignmentProposal200AdditionsItem;

export interface RowPlace {
  /** For a pick, its `proposalAdditionKey`. */
  key: string;
  need: ProposalNeed;
  firstInNeed: boolean;
  lastInShift: boolean;
}

export type ShiftRowContent =
  | { kind: 'existing'; assignee: ProposalExistingAssignee }
  | { kind: 'addition'; addition: Addition }
  | { kind: 'open'; count: number };

export type ShiftRow = RowPlace & ShiftRowContent;

export interface ExistingNameProps {
  assignee: ProposalExistingAssignee;
}

export interface RowsOfInput {
  shift: ProposalShift;
  /** Normalised filter text; empty keeps every row. */
  query: string;
}

export type RovingColumn = 'day' | 'why' | 'include';

export interface PickRowProps {
  row: ShiftRow;
  dayLabel: string;
  shiftLabel: string;
  isExcluded: boolean;
  ordinal: number | undefined;
  total: number;
  heavyLoad: number;
  severeLoad: number;
  locked: boolean;
  /** Which of this row's controls holds the table's single tab stop. */
  activeControl: RovingColumn | null;
  onToggle: (addition: Addition) => void;
  onActivate: (id: string) => void;
}

export interface ProposalShiftTableProps {
  days: ProposalDay[];
  coverageByDay: ReadonlyMap<string, ProposalCoverage>;
  folded: ReadonlySet<string>;
  onToggleDay: (day: string) => void;
  /** Normalised filter text (`normaliseQuery`); empty shows everything. */
  query: string;
  excluded: ReadonlySet<string>;
  ordinals: ReadonlyMap<string, number>;
  /** Volunteer id → everything they would serve here. */
  totals: ReadonlyMap<string, number>;
  heavyLoad: number;
  severeLoad: number;
  locked: boolean;
  timeZone: string;
  /** Stable across renders, so memoised rows stay memoised. */
  onToggle: (addition: Addition) => void;
}
