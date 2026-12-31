import { type QueryClient, useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import {
  BILLING_KEY,
  BILLING_PROFILE_KEY,
  BILLS_KEY,
  NEXT_BILL_KEY,
} from './billing-queries';
import type {
  ModuleLockState,
  OverdueAlertBillInput,
  OverdueBill,
  RefreshWhenPaidInput,
  UseBillingStandingInput,
} from './billing-standing.types';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import {
  CALLER_CAPABILITIES_QUERY_KEY,
  useCallerCapabilities,
} from '@/shared/hooks/use-caller-capabilities';
import { billingApi } from '@/utils/api-instances';

/** Under `BILLING_KEY`, so whatever reads Faturamento again reads this too. */
const STANDING_KEY = [...BILLING_KEY, 'standing'] as const;

/** How often an overdue Church is read again, to see a payment confirmed later. */
const PAYMENT_WAIT_POLL_MS = 60_000;

/** Whether a paid Module is locked, or its Lock waits for a running time block. */
export function useModuleLock(): ModuleLockState {
  const { moduleLocks = [] } = useCallerCapabilities({ onlyWatches: true });
  return {
    locked: moduleLocks.some(({ locked }) => locked),
    lockWaiting: moduleLocks.some(({ lockWaiting }) => lockWaiting),
  };
}

/** Who may see the Church's bills: the Owner and Finance. */
export function useSeesBills(): boolean {
  const { access } = useCallerCapabilities({ onlyWatches: true });
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  return access.can({
    permission: 'billing:bills.view',
    record: { churchId },
  });
}

/** Whether the overdue alert already offers to pay this Bill. */
export function useIsInOverdueAlert({ billId }: OverdueAlertBillInput) {
  const { data } = useBillingStanding({ onlyWatches: true });
  return data?.overdueBills.some((bill) => bill.billId === billId) ?? false;
}

/**
 * The overdue Bills, oldest due day first. Asked only by who may see bills;
 * read again on a timer only while something is overdue, and not in a hidden tab.
 */
export function useBillingStanding({
  onlyWatches = false,
}: UseBillingStandingInput = {}) {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  const seesBills = useSeesBills();
  return useQuery({
    queryKey: [...STANDING_KEY, churchId],
    queryFn: () => billingApi.getBillingStanding(),
    enabled: seesBills,
    refetchOnMount: !onlyWatches,
    refetchInterval: ({ state }) =>
      state.data?.overdueBills.length ? PAYMENT_WAIT_POLL_MS : false,
    meta: { showsOwnError: true },
  });
}

/** The Bill whose Lock comes first: the dates on screen are all its own. */
export function firstToLockOf(bills: OverdueBill[]): OverdueBill | undefined {
  // A reopened old Bill can lock after a newer one; the dates compare as text.
  return bills.reduce<OverdueBill | undefined>(
    (first, bill) => (first && first.lockOn <= bill.lockOn ? first : bill),
    undefined,
  );
}

function readAgain(queryClient: QueryClient) {
  for (const queryKey of [
    CALLER_CAPABILITIES_QUERY_KEY,
    BILLING_KEY,
    BILLS_KEY,
    BILLING_PROFILE_KEY,
    // Drafted previews too: unlocked, the locked month is chargeable again.
    NEXT_BILL_KEY,
    ['church-modules'],
  ]) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

/**
 * When nothing is overdue any more, what the person may do and the screens
 * about money are read again, so the banner and the locked buttons go together.
 */
export function useRefreshWhenPaid({
  queryClient,
  overdueBills,
  lock,
}: RefreshWhenPaidInput) {
  const wasOverdue = useRef(false);
  const count = overdueBills?.length;
  const { locked, lockWaiting } = lock;
  useEffect(() => {
    if (count === undefined) return;
    if (count > 0) {
      wasOverdue.current = true;
      return;
    }
    if (!(wasOverdue.current || locked || lockWaiting)) return;
    wasOverdue.current = false;
    readAgain(queryClient);
  }, [count, locked, lockWaiting, queryClient]);
}
