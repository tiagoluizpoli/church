import { now } from '@lunalabs/time';
import { fetchAndCache, type MyScheduleCacheScope } from './my-schedule-cache';
import type { CachedAssignmentDetail } from './my-schedule-schemas.types';
import { volunteerApi } from '@/utils/api-instances';

interface AssignmentDetailReadInput {
  assignmentId: string;
  scope: MyScheduleCacheScope | null;
}

/** The stored copy's key, so the shift opens offline after one online visit. */
export function assignmentDetailCacheKey(assignmentId: string): string {
  return `assignment:${assignmentId}`;
}

/**
 * The page's and the breadcrumb's one fn: a shared query refetches with
 * whichever observer's fn it holds, so both must store the same copy.
 */
export function fetchAssignmentDetail({
  assignmentId,
  scope,
}: AssignmentDetailReadInput): Promise<CachedAssignmentDetail> {
  return fetchAndCache({
    scope,
    key: assignmentDetailCacheKey(assignmentId),
    fetch: async () => ({
      ...(await volunteerApi.getAssignmentDetail(assignmentId)),
      fetchedAt: now(),
    }),
  });
}
