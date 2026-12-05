import type { Popover } from '@base-ui/react/popover';
import type { ComponentProps } from 'react';
import type { ListMinistrySwapRequests200SchedulesItemRequestsItem } from '@/infrastructure/api/churchAPI.schemas';

/** One request of the server's leader list, in its order. */
export type LeaderSwapRequest =
  ListMinistrySwapRequests200SchedulesItemRequestsItem;

/** Anything that shows one request. */
export interface SwapRequestProps {
  request: LeaderSwapRequest;
}

export type SwapRequestTagProps = ComponentProps<'button'> & SwapRequestProps;

export interface SwapRequestMarkerProps {
  assignmentId: string;
}

export interface SwapRequestSheetProps {
  request?: LeaderSwapRequest;
  /** Whether the request's Assignment is drawn on the board to anchor a balloon. */
  onBoard: boolean;
}

export interface SwapRequestNextButtonProps {
  /** The open requests, in the server's order. */
  openRequests: LeaderSwapRequest[];
  compact?: boolean;
}

/** What base-ui passes with an open change, such as why it closed. */
export type PopoverOpenChangeDetails = Popover.Root.ChangeEventDetails;
