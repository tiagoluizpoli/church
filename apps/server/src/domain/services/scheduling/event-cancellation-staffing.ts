import type { MinistryId } from '../../branded-ids';
import type { CancellationImpact } from '../planning/event-cancellation.types';
import type { SummarizeCancellationImpactInput } from './event-cancellation-staffing.types';

export function summarizeCancellationImpact({
  scope,
  event,
  resolved: { start, end },
  assignments,
  ministries,
}: SummarizeCancellationImpactInput): CancellationImpact {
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
    scope,
    eventId: event.id,
    eventTitle: event.title,
    start,
    end,
    volunteerCount: told.size,
    ministryCount: rows.filter(({ volunteerCount }) => volunteerCount > 0)
      .length,
    ministries: rows,
    openSwapRequestCount: assignments.filter((row) => row.openSwapRequest)
      .length,
  };
}
