import type { MinistryParticipation } from './entities/ministry-participation';
import type { EventWithEventTimeBlocks } from '@/modules/core/domain/entities/event';

export interface SelectPublishParticipationsInput {
  events: EventWithEventTimeBlocks[];
  participations: MinistryParticipation[];
}

/**
 * The participations a publish sends, or has sent: live Events only, from
 * `availability_requested` on, in the Events' order. A publish is refused when
 * none of them has an active Assignment.
 */
export function selectPublishParticipations({
  events,
  participations,
}: SelectPublishParticipationsInput): MinistryParticipation[] {
  return events.flatMap(({ event }) => {
    if (event.status === 'cancelled') return [];
    const participation = participations.find(
      (item) => item.eventId === event.id,
    );
    return participation && participation.state !== 'preparing'
      ? [participation]
      : [];
  });
}
