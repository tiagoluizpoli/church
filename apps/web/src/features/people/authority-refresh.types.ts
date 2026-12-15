import type { QueryClient } from '@tanstack/react-query';

export interface ResetAfterSelfDemotionInput {
  queryClient: QueryClient;
  churchId: string | undefined;
  memberId: string;
}

export interface SelfDemotionReset {
  detailReadable: boolean;
}
