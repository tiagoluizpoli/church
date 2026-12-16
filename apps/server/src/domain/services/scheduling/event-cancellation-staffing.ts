import type { MinistryId } from '../../branded-ids/ministry-id';
import type { EventCancellationImpact } from '../planning/event-cancellation.types';
import type { SummarizeCancellationImpactInput } from './event-cancellation-staffing.types';

export function summarizeCancellationImpact({
  assignments,
  ministries,
}: SummarizeCancellationImpactInput): EventCancellationImpact {
  const published = assignments.filter((row) => row.published);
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
