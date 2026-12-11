import type { Query, QueryClient } from '@tanstack/react-query';
import { postActiveChurchSwitched } from '@/shared/utils/active-church-broadcast';
import { ACTIVE_CHURCH_STATUS_QUERY_KEY } from '@/shared/utils/entry-gate-cache';

export type ActiveChurchArea = 'dashboard' | 'scheduling';

type ActiveChurchRoutePolicy =
  | { pattern: RegExp; policy: 'fallback' }
  | { pattern: RegExp; policy: 'preserve'; requiredArea: ActiveChurchArea };

interface GetActiveChurchDestinationInput {
  availableAreas: ActiveChurchArea[];
  destination: string;
}

interface GetDestinationPathnameInput {
  destination: string;
}

interface SelectActiveChurchInput {
  churchId: string;
}

interface ActiveChurchNavigatorInput {
  destination: string;
}

interface SwitchActiveChurchInput {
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

interface ClearActiveChurchScopedCacheInput {
  queryClient: QueryClient;
}

const HOME_DESTINATION = '/app';
const DESTINATION_BASE_URL = 'https://church.local';

// Every current Church-scoped route has an explicit policy. Parameterized
// resource routes deliberately fall back because their identifiers are owned
// by the previous Church context.
const ACTIVE_CHURCH_ROUTE_POLICIES: ActiveChurchRoutePolicy[] = [
  // Home is the common entry; it keeps dashboard-area Churches on `/app`.
  { pattern: /^\/app\/?$/, policy: 'preserve', requiredArea: 'dashboard' },
  {
    pattern: /^\/app\/dashboard$/,
    policy: 'preserve',
    requiredArea: 'dashboard',
  },
  { pattern: /^\/app\/availability$/, policy: 'fallback' },
  { pattern: /^\/app\/notifications$/, policy: 'fallback' },
  {
    pattern: /^\/app\/cycles\/?$/,
    policy: 'preserve',
    requiredArea: 'scheduling',
  },
  {
    pattern: /^\/app\/event-templates$/,
    policy: 'preserve',
    requiredArea: 'scheduling',
  },
  { pattern: /^\/app\/event-templates\/[^/]+$/, policy: 'fallback' },
  { pattern: /^\/app\/cycles\/[^/]+$/, policy: 'fallback' },
  {
    pattern: /^\/app\/schedules\/?$/,
    policy: 'preserve',
    requiredArea: 'scheduling',
  },
  { pattern: /^\/app\/schedules\/[^/]+$/, policy: 'fallback' },
  { pattern: /^\/app\/schedules\/[^/]+\/[^/]+$/, policy: 'fallback' },
  { pattern: /^\/app\/schedules\/[^/]+\/[^/]+\/assign$/, policy: 'fallback' },
];

export function isChurchScopedQuery(query: Query): boolean {
  // Redemption queries belong to the mounted invitation page, which shows
  // their own errors; removing them makes it refetch an accepted invitation.
  // The gate status describes the Active Church, so a switch drops it too.
  const [scope, name] = query.queryKey;
  if (scope === 'redemption') return false;
  return (
    scope !== 'active-church' || name === ACTIVE_CHURCH_STATUS_QUERY_KEY[1]
  );
}

export async function clearActiveChurchScopedCache({
  queryClient,
}: ClearActiveChurchScopedCacheInput): Promise<void> {
  await queryClient.cancelQueries({ predicate: isChurchScopedQuery });
  queryClient.removeQueries({ predicate: isChurchScopedQuery });
}

function getDestinationPathname({
  destination,
}: GetDestinationPathnameInput): string | null {
  try {
    const parsedDestination = new URL(destination, DESTINATION_BASE_URL);
    return parsedDestination.origin === DESTINATION_BASE_URL
      ? parsedDestination.pathname
      : null;
  } catch {
    return null;
  }
}

export function getActiveChurchDestination({
  availableAreas,
  destination,
}: GetActiveChurchDestinationInput): string {
  const pathname = getDestinationPathname({ destination });
  if (!pathname) return HOME_DESTINATION;

  const routePolicy = ACTIVE_CHURCH_ROUTE_POLICIES.find(({ pattern }) =>
    pattern.test(pathname),
  );

  return routePolicy?.policy === 'preserve' &&
    availableAreas.includes(routePolicy.requiredArea)
    ? destination
    : HOME_DESTINATION;
}

export async function switchActiveChurch({
  availableAreas,
  churchId,
  churchName,
  destination,
  destinationInChurch = false,
  navigate,
  queryClient,
  selectActiveChurch,
}: SwitchActiveChurchInput): Promise<void> {
  await clearActiveChurchScopedCache({ queryClient });
  await selectActiveChurch({ churchId });
  postActiveChurchSwitched({ availableAreas, churchId, churchName });
  await navigate({
    destination: destinationInChurch
      ? destination
      : getActiveChurchDestination({ availableAreas, destination }),
  });
}

interface FinishRedemptionAtHomeInput {
  queryClient: QueryClient;
  /** Typically `authClient.getSession` — refreshes the client's session cache. */
  getSession: () => Promise<unknown>;
  navigateToHome: () => void;
}

/**
 * Lands a full-success redemption on Home (`/app`) with a fresh session and
 * no stale Church-scoped cache; the entry gate resolves its one Church. The
 * cross-Church split's outcomes, which leave the User in several Churches,
 * select the destination instead (`useContinueToChurch`).
 */
export async function finishRedemptionAtHome({
  queryClient,
  getSession,
  navigateToHome,
}: FinishRedemptionAtHomeInput): Promise<void> {
  await getSession();
  await clearActiveChurchScopedCache({ queryClient });
  navigateToHome();
}
