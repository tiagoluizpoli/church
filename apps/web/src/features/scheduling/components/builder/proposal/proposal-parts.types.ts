import type { ReactNode } from 'react';
import type { ProposalCoverage } from '../../../utils/builder/assignment-proposal.utils';
import type {
  GetAssignmentProposal200AdditionsItem,
  GetAssignmentProposal200AdditionsItemReason,
} from '@/infrastructure/api/churchAPI.schemas';

export interface CoverageMeterProps {
  coverage: ProposalCoverage;
  /** Numbers only below md, so a day heading stays one line. */
  compactOnPhone?: boolean;
  className?: string;
}

export interface AttentionTagProps {
  /** Twice the usual load: louder, with an icon, so it can't blend in. */
  strong?: boolean;
  children: ReactNode;
}

export interface LoadTagProps {
  /** Everything the volunteer would serve in this Schedule. */
  total: number;
  severeLoad: number;
}

export interface InformativeReasonInput {
  reason: GetAssignmentProposal200AdditionsItemReason;
}

export interface LoadOrdinalProps {
  ordinal: number;
  total: number;
  heavyLoad: number;
  severeLoad: number;
}

export interface PickNotesProps {
  addition: GetAssignmentProposal200AdditionsItem;
  ordinal: number | undefined;
  total: number;
  heavyLoad: number;
  severeLoad: number;
}

export interface ReasonLinesInput {
  reason: GetAssignmentProposal200AdditionsItemReason;
  ordinal: number | undefined;
  total: number;
  heavyLoad: number;
}

/** One roving tab stop in a grid of row controls. */
export interface RovingProps {
  tabIndex: number;
  'data-roving': string;
  onFocus: () => void;
}

export interface ReasonPopoverProps extends ReasonLinesInput {
  name: string;
  roving?: RovingProps;
}

export interface PersonToggleProps {
  name: string;
  /** Every pick of the person is left out. */
  allOut: boolean;
  locked: boolean;
  onToggle: () => void;
  className?: string;
}
