import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type {
  LeaderSwapRequest,
  SwapRequestOutcome,
} from './swap-request-balloon.types';
import type {
  CoveredInput,
  CoveredSpot,
  CoverPick,
  SwapRequestCoverState,
  SwapRequestDrafts,
  SwapRequestStep,
} from './swap-request-flow.types';

interface SwapRequestBoardContextValue extends SwapRequestCoverState {
  ministryId: string;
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

const EMPTY: SwapRequestBoardContextValue = {
  ministryId: '',
  openRequestByAssignment: new Map(),
  onOpenSwapRequest: () => undefined,
  onCloseSwapRequest: () => undefined,
  onCovered: () => undefined,
  onStale: () => undefined,
  setSheetRail: () => undefined,
  onAnchor: () => () => undefined,
  step: 'request',
  setStep: () => undefined,
  setPick: () => undefined,
  drafts: new Map(),
  setDraft: () => undefined,
  clearDrafts: () => undefined,
  covered: new Map(),
  setCovered: () => undefined,
};

const SwapRequestBoardContext = createContext(EMPTY);

export const SwapRequestBoardProvider = SwapRequestBoardContext.Provider;

export function useSwapRequestBoard() {
  return useContext(SwapRequestBoardContext);
}

/** The cover flow's state for the board; a newly opened request starts at its request step. */
export function useSwapRequestCoverState(
  selectedSwapRequestId: string | undefined,
): SwapRequestCoverState {
  const [step, setStep] = useState<SwapRequestStep>('request');
  const [pick, setPick] = useState<CoverPick | null>();
  const [drafts, setDrafts] = useState<ReadonlyMap<string, SwapRequestDrafts>>(
    new Map(),
  );
  const [covered, setCoveredSpots] = useState<ReadonlyMap<string, CoveredSpot>>(
    new Map(),
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: resets on each newly opened request
  useEffect(() => {
    setStep('request');
    setPick(undefined);
  }, [selectedSwapRequestId]);
  const setDraft = useCallback<SwapRequestCoverState['setDraft']>(
    ({ requestId, patch }) =>
      setDrafts((current) =>
        new Map(current).set(requestId, {
          reply: '',
          placed: '',
          ...current.get(requestId),
          ...patch,
        }),
      ),
    [],
  );
  const clearDrafts = useCallback(
    (requestId: string) =>
      setDrafts((current) => {
        const next = new Map(current);
        next.delete(requestId);
        return next;
      }),
    [],
  );
  const setCovered = useCallback<SwapRequestCoverState['setCovered']>(
    ({ shiftRequirementId, spot }) =>
      setCoveredSpots((current) => {
        const next = new Map(current);
        if (spot) next.set(shiftRequirementId, spot);
        else next.delete(shiftRequirementId);
        return next;
      }),
    [],
  );
  return useMemo(
    () => ({
      step,
      setStep,
      pick,
      setPick,
      drafts,
      setDraft,
      clearDrafts,
      covered,
      setCovered,
    }),
    [step, pick, drafts, setDraft, clearDrafts, covered, setCovered],
  );
}
