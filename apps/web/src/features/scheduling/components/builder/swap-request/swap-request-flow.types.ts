import type { LeaderSwapRequest } from './swap-request-balloon.types';

/** Where the balloon is: the request, Manter, choosing who covers, or the cover's confirm. */
export type SwapRequestStep = 'request' | 'keep' | 'covering' | 'confirm';

/** Who takes the spot; `null` is "Só tirar", leaving it open. */
export interface CoverPick {
  volunteerId: string;
  volunteerName: string;
}

/** The leader's messages for one request, kept across steps until it is resolved. */
export interface SwapRequestDrafts {
  /** To the requester (Manter's reply, or the cover's message). */
  reply: string;
  /** To the person who takes the spot. */
  placed: string;
}

/** A spot this leader just covered, shown on its cell until undone. */
export interface CoveredSpot {
  requestId: string;
  /** Who took it; absent when it was left open. */
  volunteerId?: string;
}

export interface SetDraftInput {
  requestId: string;
  patch: Partial<SwapRequestDrafts>;
}

export interface SetCoveredInput {
  shiftRequirementId: string;
  /** `null` forgets it. */
  spot: CoveredSpot | null;
}

export interface CoveredInput {
  request: LeaderSwapRequest;
  volunteerId?: string;
}

/** The cover flow's board-level state: it outlives the balloon while the cell's picker chooses. */
export interface SwapRequestCoverState {
  step: SwapRequestStep;
  setStep: (step: SwapRequestStep) => void;
  /** Undefined until chosen; `null` for Só tirar. */
  pick?: CoverPick | null;
  setPick: (pick: CoverPick | null | undefined) => void;
  /** Read when a message field mounts; writing it never re-renders the board. */
  drafts: ReadonlyMap<string, SwapRequestDrafts>;
  setDraft: (input: SetDraftInput) => void;
  clearDrafts: (requestId: string) => void;
  /** Requirement id → the cover this leader just made there. */
  covered: ReadonlyMap<string, CoveredSpot>;
  setCovered: (input: SetCoveredInput) => void;
}

/** One open request's balloon: the request, Manter or the cover, with its drafts. */
export interface SwapRequestFlowState {
  request: LeaderSwapRequest;
  step: SwapRequestStep;
  setStep: (step: SwapRequestStep) => void;
  pick?: CoverPick | null;
  setPick: (pick: CoverPick | null | undefined) => void;
  clearDrafts: () => void;
}

/** One of a request's messages: `reply` to the requester, `placed` to the person who takes the spot. */
export interface UseSwapRequestDraftInput {
  requestId: string;
  field: keyof SwapRequestDrafts;
}

export interface SwapRequestFlowProps {
  flow: SwapRequestFlowState;
  /** Its Assignment is on the board, where the cell's picker or the rail can cover it. */
  anchored?: boolean;
}
