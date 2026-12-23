import type { SummarizeCancellationImpactInput } from './event-cancellation-staffing.types';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { EventCancellationImpact } from '@/modules/core/domain/services/planning/event-cancellation.types';

export function summarizeCancellationImpact({
  assignments,
  ministries,
}: SummarizeCancellationImpactInput): EventCancellationImpact {
  // Only the Volunteers N9 tells count: a Person who deleted their account is told nothing.
  const published = assignments.filter(
    (row) => row.published && row.volunteerId !== null,
  );
  const toldIn = (ministryId: MinistryId) =>
    new Set(
      published
        .filter((row) => row.ministryId === ministryId)
        .map(({ volunteerId }) => volunteerId),
    ).size;
  const rows = ministries.map(({ id, name }) => ({
    ministryId: id,
    ministryName: name,
    volunteerCount: toldIn(id),
  }));
  const told = new Set(published.map(({ volunteerId }) => volunteerId));
  return {
    volunteerCount: told.size,
    ministryCount: rows.filter(({ volunteerCount }) => volunteerCount > 0)
      .length,
    ministries: rows,
    openSwapRequestCount: assignments.filter((row) => row.openSwapRequest)
      .length,
  };
}
