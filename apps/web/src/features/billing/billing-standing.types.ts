import type { QueryClient } from '@tanstack/react-query';
import type { GetBillingStanding200 } from '@/infrastructure/api/churchAPI.schemas';

/** An overdue Bill as `getBillingStanding` answers it. */
export type OverdueBill = GetBillingStanding200['overdueBills'][number];

export interface ModuleLockState {
  locked: boolean;
  lockWaiting: boolean;
}

export interface RefreshWhenPaidInput {
  queryClient: QueryClient;
  /** Undefined until the standing answers. */
  overdueBills?: OverdueBill[];
  lock: ModuleLockState;
}

export interface OverdueAlertBillInput {
  billId: string;
}

export interface UseBillingStandingInput {
  /** The page has just read it: mounting doesn't read it again. */
  onlyWatches?: boolean;
}
