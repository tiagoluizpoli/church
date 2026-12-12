import type { QueryClient } from '@tanstack/react-query';

export type ActiveChurchArea = 'dashboard' | 'scheduling';

export type ActiveChurchRoutePolicy =
  | { pattern: RegExp; policy: 'fallback' }
  | { pattern: RegExp; policy: 'preserve'; requiredArea: ActiveChurchArea };

export interface GetActiveChurchDestinationInput {
  availableAreas: ActiveChurchArea[];
  destination: string;
}

export interface GetDestinationPathnameInput {
  destination: string;
}

export interface SelectActiveChurchInput {
  churchId: string;
}

export interface ActiveChurchNavigatorInput {
  destination: string;
}

export interface SwitchActiveChurchInput {
  availableAreas: ActiveChurchArea[];
  churchId: string;
  churchName: string;
  destination: string;
  /** The destination is the new Church's own page (a link that named it): land on it as is,
   * rather than applying the policy for a page of the Church being left. */
  destinationInChurch?: boolean;
  queryClient: QueryClient;
  selectActiveChurch: (input: SelectActiveChurchInput) => Promise<void> | void;
  navigate: (input: ActiveChurchNavigatorInput) => Promise<void> | void;
}

export interface ClearActiveChurchScopedCacheInput {
  queryClient: QueryClient;
}

export interface FinishRedemptionAtHomeInput {
  queryClient: QueryClient;
  /** Typically `authClient.getSession` — refreshes the client's session cache. */
  getSession: () => Promise<unknown>;
  navigateToHome: () => void;
}
