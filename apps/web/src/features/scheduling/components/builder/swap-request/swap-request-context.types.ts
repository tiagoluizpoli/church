import type { ReactNode } from 'react';
import type {
  LeaderSwapRequest,
  SwapRequestOutcome,
} from './swap-request-balloon.types';
import type {
  CoveredInput,
  SwapRequestCoverState,
} from './swap-request-flow.types';

export interface SwapRequestBoardContextValue extends SwapRequestCoverState {
  ministryId: string;
  /** False for a caller who may only read the requests. */
  canResolve?: boolean;
  /** Assignment id → its genuinely open, not-started Swap request. */
  openRequestByAssignment: ReadonlyMap<string, LeaderSwapRequest>;
  /** The request whose balloon is open. */
  selectedSwapRequestId?: string;
  /** The Assignment whose cell picker chooses who covers it, while covering. */
  coveringAssignmentId?: string;
  onOpenSwapRequest: (swapRequestId: string) => void;
  onCloseSwapRequest: () => void;
  /** Marks the spot a confirmed cover changed. */
  onCovered: (input: CoveredInput) => void;
  /** An action found the request no longer open: show its outcome instead. */
  onStale: (swapRequestId: string) => void;
  /** The selected request when it is no longer open, read for its outcome. */
  outcome?: SwapRequestOutcome;
  /** The requirement (cell) the outcome anchors on, when its spot is on the board. */
  outcomeAnchor?: string;
  /** That cell is on screen, not hidden by a filter. */
  outcomeOnBoard?: boolean;
  /** On a phone, while covering: where the sheet holds the board's rail. */
  sheetRail?: HTMLElement | null;
  setSheetRail: (element: HTMLElement | null) => void;
  /** A request's tag says it is on screen; returns the call that says it left. */
  onAnchor: (assignmentId: string) => () => void;
}

/** What the cells, the chips and the rail read: it changes only as covering starts, ends or lands. */
export type SwapCoverValue = Pick<
  SwapRequestBoardContextValue,
  'covered' | 'coveringAssignmentId' | 'sheetRail'
>;

/** What every tag reads: it changes only with the open requests. */
export type SwapRequestsValue = Pick<
  SwapRequestBoardContextValue,
  'openRequestByAssignment' | 'onOpenSwapRequest' | 'onAnchor'
>;

export interface SwapRequestBoardProviderProps {
  value: SwapRequestBoardContextValue;
  children: ReactNode;
}
