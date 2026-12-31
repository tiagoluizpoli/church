import type { QueryKey } from '@tanstack/react-query';
import { createContext, type ReactNode, useContext } from 'react';

const AccessReadsContext = createContext<readonly QueryKey[] | undefined>(
  undefined,
);

interface AccessReadsProviderProps {
  /** A module constant: a new array each render would re-render every reader. */
  reads: readonly QueryKey[];
  children: ReactNode;
}

/** Hands Core the Modules' reads that follow a person's access. */
export function AccessReadsProvider({
  reads,
  children,
}: AccessReadsProviderProps) {
  return (
    <AccessReadsContext.Provider value={reads}>
      {children}
    </AccessReadsContext.Provider>
  );
}

/** Query keys to refresh or drop when someone's Ministry, Roles or level changes. */
export function useAccessReads(): readonly QueryKey[] {
  const reads = useContext(AccessReadsContext);
  if (reads === undefined) {
    throw new Error(
      'useAccessReads must be used within an AccessReadsProvider',
    );
  }
  return reads;
}
