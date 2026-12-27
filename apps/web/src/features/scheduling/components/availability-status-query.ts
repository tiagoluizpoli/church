import type { ScheduleScope } from '@/features/scheduling/components/availability-status-section.types';
import { adminApi } from '@/utils/api-instances';

const ANSWERS_REFRESH_MS = 30_000;

/** The answers read's cache key: invalidating it refreshes every reader of one Schedule's answers. */
export function availabilityStatusQueryKey({
  cycleId,
  ministryId,
}: ScheduleScope) {
  return ['availability-status', cycleId, ministryId] as const;
}

/**
 * Who was asked and who answered, with the deadline and the reminder cooldown.
 * Montar escala's Respostas, its block footers, Publicar and the answers panel
 * share this one cache entry; the roster pages are a read of their own.
 */
export function availabilityStatusQuery({
  cycleId,
  ministryId,
}: ScheduleScope) {
  return {
    queryKey: availabilityStatusQueryKey({ cycleId, ministryId }),
    queryFn: () =>
      adminApi.getCycleAvailabilityStatus(cycleId, { ministryId, limit: 1 }),
    // Volunteers confirm from their own phones: the counts follow, as the board does.
    refetchInterval: ANSWERS_REFRESH_MS,
  };
}
