import type { QueryClient, QueryKey } from '@tanstack/react-query';

export interface ResetAfterSelfDemotionInput {
  queryClient: QueryClient;
  churchId: string | undefined;
  memberId: string;
  /** The Modules' reads that follow a person's access. */
  accessReads: readonly QueryKey[];
}

export interface SelfDemotionReset {
  detailReadable: boolean;
}
