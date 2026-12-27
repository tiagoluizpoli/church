import { createContext, type ReactNode, useContext } from 'react';
import type { CycleAction } from '@/shared/components/cycle-actions.types';

const CycleActionContext = createContext<CycleAction | undefined>(undefined);

interface CycleActionProviderProps {
  /** A module constant, so the slot keeps its identity between renders. */
  action: CycleAction;
  children: ReactNode;
}

/** Hands Core's Cycle page the action a Module adds to it. */
export function CycleActionProvider({
  action,
  children,
}: CycleActionProviderProps) {
  return (
    <CycleActionContext.Provider value={action}>
      {children}
    </CycleActionContext.Provider>
  );
}

/** The Modules' action on a Cycle's page, when one is provided. */
export function useCycleAction(): CycleAction | undefined {
  return useContext(CycleActionContext);
}
