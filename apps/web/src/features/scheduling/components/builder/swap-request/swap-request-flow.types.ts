import type { LeaderSwapRequest } from './swap-request-balloon.types';

/** One open request's balloon: the request itself, or the Manter step with its draft. */
export interface SwapRequestFlowState {
  request: LeaderSwapRequest;
  step: 'request' | 'keep';
  setStep: (step: 'request' | 'keep') => void;
  /** The message to the requester, kept across steps. */
  draft: string;
  setDraft: (draft: string) => void;
}

export interface SwapRequestFlowProps {
  flow: SwapRequestFlowState;
}
