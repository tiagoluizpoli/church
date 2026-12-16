import type { CompareRowsInput } from '@/features/core/notifications/hooks/use-notification-inbox.types';

/**
 * The server's order: newest first, then the higher id. Only to merge rows the
 * client keeps (read rows, poll arrivals) into server pages; every list is
 * ordered by the server.
 */
export function newestFirst({ left, right }: CompareRowsInput): number {
  if (left.createdAt !== right.createdAt)
    return left.createdAt < right.createdAt ? 1 : -1;
  return left.id < right.id ? 1 : -1;
}
