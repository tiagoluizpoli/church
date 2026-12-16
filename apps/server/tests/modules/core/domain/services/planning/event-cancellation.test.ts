import { NotFoundError } from '@lunalabs/building-blocks';
import { parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import { Event } from '@/modules/core/domain/entities/event';
import { EventTimeBlock } from '@/modules/core/domain/entities/event-time-block';
import { AdminCancellationWindowClosedError } from '@/modules/core/domain/errors/admin-cancellation-window-closed';
import { IllegalStateTransitionError } from '@/modules/core/domain/errors/illegal-state-transition';
import { resolveCancellationScope } from '@/modules/core/domain/services/planning/event-cancellation';

const CHURCH_ID = '11111111-1111-4111-8111-111111111111';
const at = (hour: number) =>
  parseInstant({
    value: `2026-10-18T${String(hour).padStart(2, '0')}:00:00.000Z`,
  });

const welcomeId = '33333333-3333-4333-8333-333333333331' as EventTimeBlockId;
const serviceId = '33333333-3333-4333-8333-333333333332' as EventTimeBlockId;
const closingId = '33333333-3333-4333-8333-333333333333' as EventTimeBlockId;
const event = new Event({
  props: {
    churchId: CHURCH_ID,
    cycleId: '22222222-2222-4222-8222-222222222222',
    title: 'Sunday',
    start: at(12),
    end: at(16),
    status: 'scheduled',
  },
});

interface BlockInput {
  id: EventTimeBlockId;
  start: number;
  end: number;
  status?: 'active' | 'cancelled';
}

const block = ({ id, start, end, status }: BlockInput) =>
  new EventTimeBlock({
    id,
    props: {
      churchId: CHURCH_ID,
      eventId: event.id,
      startTime: at(start),
      endTime: at(end),
      status,
    },
  });

const blocks = [
  block({ id: welcomeId, start: 12, end: 13 }),
  block({ id: serviceId, start: 13, end: 15 }),
  block({ id: closingId, start: 15, end: 16, status: 'cancelled' }),
];

describe('resolveCancellationScope', () => {
  it('covers the Event bounds and its active blocks before the Event starts', () => {
    expect(
      resolveCancellationScope({
        scope: { kind: 'event' },
        event,
        eventTimeBlocks: blocks,
        now: at(11),
      }),
    ).toEqual({
      start: at(12),
      end: at(16),
      eventTimeBlockIds: [welcomeId, serviceId],
    });
  });

  it('closes the Event window at its start', () => {
    expect(() =>
      resolveCancellationScope({
        scope: { kind: 'event' },
        event,
        eventTimeBlocks: blocks,
        now: at(12),
      }),
    ).toThrow(AdminCancellationWindowClosedError);
  });

  it('judges a block by its own start while a sibling has started', () => {
    expect(
      resolveCancellationScope({
        scope: { kind: 'eventTimeBlock', eventTimeBlockId: serviceId },
        event,
        eventTimeBlocks: blocks,
        now: at(12),
      }),
    ).toEqual({ start: at(13), end: at(15), eventTimeBlockIds: [serviceId] });
    expect(() =>
      resolveCancellationScope({
        scope: { kind: 'eventTimeBlock', eventTimeBlockId: serviceId },
        event,
        eventTimeBlocks: blocks,
        now: at(13),
      }),
    ).toThrow(AdminCancellationWindowClosedError);
  });

  it('refuses an already-cancelled block and a block of another Event', () => {
    expect(() =>
      resolveCancellationScope({
        scope: { kind: 'eventTimeBlock', eventTimeBlockId: closingId },
        event,
        eventTimeBlocks: blocks,
        now: at(11),
      }),
    ).toThrow(IllegalStateTransitionError);
    expect(() =>
      resolveCancellationScope({
        scope: {
          kind: 'eventTimeBlock',
          eventTimeBlockId:
            '44444444-4444-4444-8444-444444444444' as EventTimeBlockId,
        },
        event,
        eventTimeBlocks: blocks,
        now: at(11),
      }),
    ).toThrow(NotFoundError);
  });
});
