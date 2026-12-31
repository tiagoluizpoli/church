import type { ReactNode } from 'react';
import type {
  OpenPlace,
  ProposalVolunteerGroup,
  SetIncludedInput,
} from './proposal-side-views';

export interface RailPerson {
  group: ProposalVolunteerGroup;
  total: number;
}

export interface ProposalRailProps {
  /** Heaviest first, from the whole proposal, so rows never reshuffle. */
  people: RailPerson[];
  /** The day strip, which moves here on wide screens. */
  days?: ReactNode;
  openPlaces: OpenPlace[];
  excluded: ReadonlySet<string>;
  severeLoad: number;
  locked: boolean;
  timeZone: string;
  onSetIncluded: (input: SetIncludedInput) => void;
  onJumpToDay: (day: string) => void;
  onShowVolunteers: () => void;
  onShowGaps: () => void;
}
