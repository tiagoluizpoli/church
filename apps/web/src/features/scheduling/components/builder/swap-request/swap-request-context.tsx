import { createContext, useContext } from 'react';
import type { LeaderSwapRequest } from './swap-request-balloon.types';

interface SwapRequestBoardContextValue {
  ministryId: string;
  /** Assignment id → its genuinely open, not-started Swap request. */
  openRequestByAssignment: ReadonlyMap<string, LeaderSwapRequest>;
  /** The request whose balloon is open. */
  selectedSwapRequestId?: string;
  onOpenSwapRequest: (swapRequestId: string) => void;
  onCloseSwapRequest: () => void;
}

const EMPTY: SwapRequestBoardContextValue = {
  ministryId: '',
  openRequestByAssignment: new Map(),
  onOpenSwapRequest: () => undefined,
  onCloseSwapRequest: () => undefined,
};

const SwapRequestBoardContext = createContext(EMPTY);

export const SwapRequestBoardProvider = SwapRequestBoardContext.Provider;

export function useSwapRequestBoard() {
  return useContext(SwapRequestBoardContext);
}
