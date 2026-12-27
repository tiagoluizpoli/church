import type { Popover } from '@base-ui/react/popover';
import type { ComponentProps, RefObject } from 'react';
import type { SwapRequestStep } from './swap-request-flow.types';
import type {
  GetMinistrySwapRequest200,
  ListMinistrySwapRequests200SchedulesItemRequestsItem,
} from '@/infrastructure/api/churchAPI.schemas';

/** One request of the server's leader list, in its order. */
export type LeaderSwapRequest =
  ListMinistrySwapRequests200SchedulesItemRequestsItem;

/** One request in any status, as the read-only outcome shows it. */
export type SwapRequestOutcome = GetMinistrySwapRequest200;

/** The facts every view of a request names: who, where and when. */
export type SwapRequestFacts = Pick<
  LeaderSwapRequest,
  | 'volunteerName'
  | 'sectorName'
  | 'roleName'
  | 'eventTitle'
  | 'startsAt'
  | 'endsAt'
>;

export interface SwapRequestFactsProps {
  request: SwapRequestFacts;
}

export interface SwapRequestOutcomeAnchorProps {
  /** The cell's spot; the balloon shows only on the outcome's own spot. */
  shiftRequirementId: string;
}

export interface SwapRequestOutcomeProps {
  outcome: SwapRequestOutcome;
}

/** Anything that shows one request. */
export interface SwapRequestProps {
  request: LeaderSwapRequest;
}

export interface BalloonContentProps extends SwapRequestProps {
  /** The board the covering strip stays within, clear of the rail. */
  board?: Element | null;
  /** The person's split chip: what the covering strip stays above. */
  chip?: Element | null;
}

export type SwapRequestTagProps = ComponentProps<'button'> & SwapRequestProps;

export interface SwapRequestMarkerProps {
  assignmentId: string;
}

export interface SwapRequestTagForProps {
  assignmentId: string;
  request: LeaderSwapRequest;
}

export interface SwapRequestSheetProps {
  request?: LeaderSwapRequest;
  /** Whether the request's Assignment is drawn on the board to anchor a balloon. */
  onBoard: boolean;
}

export interface SwapRequestSheetFlowProps extends SwapRequestProps {
  onBoard: boolean;
}

export interface SwapRequestNextButtonProps {
  /** The open requests, in the server's order. */
  openRequests: LeaderSwapRequest[];
  compact?: boolean;
}

/** What base-ui passes with an open change, such as why it closed. */
export type PopoverOpenChangeDetails = Popover.Root.ChangeEventDetails;

export interface UseStepFocusInput {
  step: SwapRequestStep;
  bodyRef: RefObject<HTMLDivElement | null>;
  /** The desktop balloon, whose content remounts as a new popup after covering. */
  balloon?: boolean;
}
