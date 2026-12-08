import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type {
  SwapCoverValue,
  SwapRequestBoardContextValue,
  SwapRequestBoardProviderProps,
  SwapRequestsValue,
} from './swap-request-context.types';
import type {
  CoveredSpot,
  CoverPick,
  SwapRequestCoverState,
  SwapRequestDrafts,
  SwapRequestStep,
} from './swap-request-flow.types';

export type { SwapRequestBoardContextValue } from './swap-request-context.types';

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
const SwapCoverContext = createContext<SwapCoverValue>(EMPTY);
const SwapRequestsContext = createContext<SwapRequestsValue>(EMPTY);

/**
 * The board's Swap request state, split by how often it changes. A balloon
 * opening or moving step changes only the whole-flow value, so the cells and
 * chips, which read the cover and the requests, do not re-render for it.
 */
export function SwapRequestBoardProvider({
  value,
  children,
}: SwapRequestBoardProviderProps) {
  const {
    covered,
    coveringAssignmentId,
    sheetRail,
    openRequestByAssignment,
    onOpenSwapRequest,
    onAnchor,
  } = value;
  const cover = useMemo(
    () => ({ covered, coveringAssignmentId, sheetRail }),
    [covered, coveringAssignmentId, sheetRail],
  );
  const requests = useMemo(
    () => ({ openRequestByAssignment, onOpenSwapRequest, onAnchor }),
    [openRequestByAssignment, onOpenSwapRequest, onAnchor],
  );
  return (
    <SwapRequestBoardContext.Provider value={value}>
      <SwapCoverContext.Provider value={cover}>
        <SwapRequestsContext.Provider value={requests}>
          {children}
        </SwapRequestsContext.Provider>
      </SwapCoverContext.Provider>
    </SwapRequestBoardContext.Provider>
  );
}

/** The whole flow: for the balloon, the sheet and the open request's own tag. */
export function useSwapRequestBoard() {
  return useContext(SwapRequestBoardContext);
}

/** The spot being covered and the spots a cover changed: for cells, chips and the rail. */
export function useSwapCover() {
  return useContext(SwapCoverContext);
}

/** Which Assignments have an open request: for the tags. */
export function useSwapRequests() {
  return useContext(SwapRequestsContext);
}

/** The cover flow's state for the board; a newly opened request starts at its request step. */
export function useSwapRequestCoverState(
  selectedSwapRequestId: string | undefined,
): SwapRequestCoverState {
  const [step, setStep] = useState<SwapRequestStep>('request');
  const [pick, setPick] = useState<CoverPick | null>();
  // Written on each keystroke, so it never changes the board's context: each textarea keeps its own state.
  const [drafts] = useState(() => new Map<string, SwapRequestDrafts>());
  const [covered, setCoveredSpots] = useState<ReadonlyMap<string, CoveredSpot>>(
    new Map(),
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: resets on each newly opened request
  useEffect(() => {
    setStep('request');
    setPick(undefined);
  }, [selectedSwapRequestId]);
  const setDraft = useCallback<SwapRequestCoverState['setDraft']>(
    ({ requestId, patch }) => {
      drafts.set(requestId, {
        reply: '',
        placed: '',
        ...drafts.get(requestId),
        ...patch,
      });
    },
    [drafts],
  );
  const clearDrafts = useCallback(
    (requestId: string) => {
      drafts.delete(requestId);
    },
    [drafts],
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
