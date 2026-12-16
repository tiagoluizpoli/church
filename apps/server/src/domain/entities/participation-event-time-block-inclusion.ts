import type {
  ChurchId,
  EventTimeBlockId,
  MinistryParticipationId,
} from '../branded-ids';

/** Presence of a row means the ministry serves this event time block (R3). */
export interface ParticipationEventTimeBlockInclusion {
  churchId: ChurchId;
  participationId: MinistryParticipationId;
  eventTimeBlockId: EventTimeBlockId;
}
