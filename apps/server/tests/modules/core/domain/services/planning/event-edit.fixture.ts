import { parseCalendarDay, parseInstant } from '@lunalabs/time';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import { Cycle } from '@/modules/core/domain/entities/cycle';
import { Event } from '@/modules/core/domain/entities/event';
import { EventTimeBlock } from '@/modules/core/domain/entities/event-time-block';
import { proposeEdit } from '@/modules/core/domain/services/planning/event-edit';
import type { EditProposal } from '@/modules/core/domain/services/planning/event-edit.types';

/** The Sunday the edit tests propose against: Welcome 12–13 and Service 13–15. */
const CHURCH_ID = '11111111-1111-4111-8111-111111111111';
const TIME_ZONE = 'America/Sao_Paulo';
// São Paulo is UTC-3 all year: 12:00Z is 09:00 local.
export const at = (hour: number, minute = 0) =>
  parseInstant({
    value: `2026-10-18T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00.000Z`,
  });
export const BEFORE = parseInstant({ value: '2026-10-01T15:00:00.000Z' });

const cycle = new Cycle({
  props: {
    churchId: CHURCH_ID,
    name: 'October',
    startDate: parseCalendarDay({ value: '2026-10-12' }),
    endDate: parseCalendarDay({ value: '2026-10-25' }),
    state: 'open',
  },
});
export const welcomeId =
  '33333333-3333-4333-8333-333333333331' as EventTimeBlockId;
export const serviceId =
  '33333333-3333-4333-8333-333333333332' as EventTimeBlockId;
const event = new Event({
  props: {
    churchId: CHURCH_ID,
    cycleId: cycle.id,
    title: 'Sunday',
    start: at(12),
    end: at(15),
    status: 'scheduled',
  },
});
const block = (
  id: EventTimeBlockId,
  label: string,
  start: number,
  end: number,
) =>
  new EventTimeBlock({
    id,
    props: {
      churchId: CHURCH_ID,
      eventId: event.id,
      startTime: at(start),
      endTime: at(end),
      label,
    },
  });
const stored = [
  block(welcomeId, 'Welcome', 12, 13),
  block(serviceId, 'Service', 13, 15),
];

interface ProposeInput {
  now?: ReturnType<typeof at>;
  start?: number;
  end?: number;
  blocks?: {
    id?: EventTimeBlockId;
    label: string;
    start: number;
    end: number;
  }[];
}

export function propose({
  now = BEFORE,
  start = 12,
  end = 17,
  blocks = [
    { id: welcomeId, label: 'Welcome', start: 12, end: 13 },
    { id: serviceId, label: 'Service', start: 13, end: 17 },
  ],
}: ProposeInput = {}): EditProposal {
  return proposeEdit({
    event,
    eventTimeBlocks: stored,
    proposed: {
      start: at(start),
      end: at(end),
      eventTimeBlocks: blocks.map(({ id, label, start, end: blockEnd }) => ({
        id,
        label,
        startTime: at(start),
        endTime: at(blockEnd),
      })),
    },
    now,
    cycle,
    timeZone: TIME_ZONE,
  });
}
