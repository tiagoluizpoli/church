import type { ProposalDay } from '../../../utils/builder/assignment-proposal.utils';
import type { SetIncludedInput } from './proposal-side-views';
import type { GetAssignmentProposal200AdditionsItem } from '@/infrastructure/api/churchAPI.schemas';

export type Addition = GetAssignmentProposal200AdditionsItem;

export interface AttentionPerson {
  volunteerId: string;
  name: string;
  total: number;
  /** Every pick of theirs in the proposal. */
  additions: Addition[];
  /** The picks from the heavy-load line on, in time order. */
  flagged: Addition[];
}

export interface ProposalAttentionProps {
  days: ProposalDay[];
  people: AttentionPerson[];
  onlyOption: Addition[];
  excluded: ReadonlySet<string>;
  /** Places of the whole proposal, so a row keeps its ordinal while out. */
  ordinals: ReadonlyMap<string, number>;
  heavyLoad: number;
  severeLoad: number;
  locked: boolean;
  timeZone: string;
  onToggle: (addition: Addition) => void;
  onSetIncluded: (input: SetIncludedInput) => void;
}

export interface PickRowInput {
  addition: Addition;
  /** The single-option list: name shown, single-option tag. */
  singleOption: boolean;
}
