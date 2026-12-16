import { fromDate } from '@lunalabs/time';
import type { ChurchId } from '../../domain/branded-ids/church-id';
import type { EventId } from '../../domain/branded-ids/event-id';
import type { EventProps } from '../../domain/entities/event';
import { Event } from '../../domain/entities/event';
import type { EventRow } from './event.mapper.types';

export function mapEvent(row: EventRow): Event {
  const props: EventProps = {
    churchId: row.churchId as ChurchId,
    cycleId: row.cycleId as EventProps['cycleId'],
    sourceTemplateId:
      (row.sourceTemplateId as EventProps['sourceTemplateId']) ?? undefined,
    title: row.title,
    description: row.description ?? undefined,
    location: row.location ?? undefined,
    start: fromDate({ date: row.start }),
    end: fromDate({ date: row.end }),
    status: row.status as EventProps['status'],
    isHidden: row.isHidden,
  };

  return new Event({
    props,
    id: row.id as EventId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}
