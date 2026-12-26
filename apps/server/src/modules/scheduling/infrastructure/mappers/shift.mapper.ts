import { fromDate } from '@lunalabs/time';
import type { MinistryParticipationId } from '../../domain/branded-ids/ministry-participation-id';
import type { ShiftId } from '../../domain/branded-ids/shift-id';
import type { ShiftProps } from '../../domain/entities/shift';
import { Shift } from '../../domain/entities/shift';
import type { ShiftRow } from './shift.mapper.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';

export function mapShift(row: ShiftRow): Shift {
  const props: ShiftProps = {
    churchId: row.churchId as ChurchId,
    participationId: row.participationId as MinistryParticipationId,
    eventTimeBlockId: row.eventTimeBlockId as EventTimeBlockId,
    startTime: fromDate({ date: row.startTime }),
    endTime: fromDate({ date: row.endTime }),
    label: row.label ?? undefined,
  };

  return new Shift({
    props,
    id: row.id as ShiftId,
    createdAt: row.createdAt,
  });
}
