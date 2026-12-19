import type { QueryClient } from '@tanstack/react-query';

export interface ModuleOffErrorInput {
  error: unknown;
}

export interface AccessInput {
  queryClient: QueryClient;
}
