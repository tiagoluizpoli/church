import { fromDate } from '@lunalabs/time';
import type { MinistryParticipationId } from '../../domain/branded-ids/ministry-participation-id';
import type { MinistryParticipationProps } from '../../domain/entities/ministry-participation';
import { MinistryParticipation } from '../../domain/entities/ministry-participation';
import type { ParticipationEventTimeBlockInclusion } from '../../domain/entities/participation-event-time-block-inclusion';
import type {
  MinistryParticipationRow,
  ParticipationEventTimeBlockInclusionRow,
} from './ministry-participation.mapper.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { EventId } from '@/modules/core/domain/branded-ids/event-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';

export function mapMinistryParticipation(
  row: MinistryParticipationRow,
): MinistryParticipation {
  const props: MinistryParticipationProps = {
    churchId: row.churchId as ChurchId,
    ministryId: row.ministryId as MinistryId,
    eventId: row.eventId as EventId,
    state: row.state as MinistryParticipationProps['state'],
    touchedAt: row.touchedAt ? fromDate({ date: row.touchedAt }) : null,
  };

  return new MinistryParticipation({
    props,
    id: row.id as MinistryParticipationId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

export function mapParticipationEventTimeBlockInclusion(
  row: ParticipationEventTimeBlockInclusionRow,
): ParticipationEventTimeBlockInclusion {
  // The served block has no row id of its own: the pair is its identity.
  return {
    churchId: row.churchId as ChurchId,
    participationId: row.participationId as MinistryParticipationId,
    eventTimeBlockId: row.eventTimeBlockId as EventTimeBlockId,
  };
}
