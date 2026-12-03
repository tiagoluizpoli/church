import type { QueryClient } from '@tanstack/react-query';
import type { authClient } from '@/lib/auth-client';

export type Session = Awaited<ReturnType<typeof authClient.getSession>>;

export interface EntryGateInput {
  queryClient: QueryClient;
}
