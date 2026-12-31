import { NotFoundError } from '@lunalabs/building-blocks';
import { describe, expect, it } from 'vitest';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import { EditWindowClosedError } from '@/modules/core/domain/errors/edit-window-closed';
import { EventGraphRuleError } from '@/modules/core/domain/errors/event-graph-rule';
import { TimeInPastError } from '@/modules/core/domain/errors/time-in-past';
import {
  at,
  propose,
  serviceId,
  welcomeId,
} from '@/tests/modules/core/domain/services/planning/event-edit.fixture';

describe('proposeEdit', () => {
  it('pairs each kept block with its previous bounds, lists added blocks and drops unnamed unstaffed ones', () => {
    const proposal = propose({
      blocks: [
        { id: serviceId, label: 'Service', start: 13, end: 16 },
        { label: 'Lunch', start: 16, end: 17 },
      ],
    });

    expect(proposal).toEqual({
      previousEvent: { start: at(12), end: at(15) },
      proposedEvent: { start: at(12), end: at(17) },
      eventTimeBlocks: [
        {
          eventTimeBlockId: serviceId,
          label: 'Service',
          change: 'kept',
          previous: { start: at(13), end: at(15) },
          proposed: { start: at(13), end: at(16) },
        },
        {
          eventTimeBlockId: undefined,
          label: 'Lunch',
          change: 'added',
          previous: undefined,
          proposed: { start: at(16), end: at(17) },
        },
        {
          eventTimeBlockId: welcomeId,
          label: 'Welcome',
          change: 'dropped',
          previous: { start: at(12), end: at(13) },
          proposed: undefined,
        },
      ],
    });
  });

  it('allows an Event that is running', () => {
    expect(propose({ now: at(14) }).proposedEvent).toEqual({
      start: at(12),
      end: at(17),
    });
  });

  it('refuses an Event that has ended', () => {
    expect(() => propose({ now: at(15) })).toThrow(EditWindowClosedError);
  });

  it('refuses moving the Event start to a time that already passed', () => {
    expect(() =>
      propose({
        now: at(11),
        start: 10,
        blocks: [
          { id: welcomeId, label: 'Welcome', start: 10, end: 13 },
          { id: serviceId, label: 'Service', start: 13, end: 17 },
        ],
      }),
    ).toThrow(TimeInPastError);
  });

  it('refuses retiming a block of a running Event to a time that already passed', () => {
    expect(() =>
      propose({
        now: at(14),
        blocks: [{ id: serviceId, label: 'Service', start: 12, end: 17 }],
      }),
    ).toThrow(TimeInPastError);
  });

  it('refuses adding a block that starts at a time that already passed', () => {
    expect(() =>
      propose({
        now: at(14),
        blocks: [
          { id: welcomeId, label: 'Welcome', start: 12, end: 13 },
          { id: serviceId, label: 'Service', start: 13, end: 14 },
          { label: 'Lunch', start: 14, end: 17 },
        ],
      }),
    ).toThrow(TimeInPastError);
  });

  it('refuses a proposal that breaks the final-graph rules', () => {
    expect(() =>
      propose({
        end: 16,
        blocks: [{ id: serviceId, label: 'Service', start: 13, end: 17 }],
      }),
    ).toThrow(EventGraphRuleError);
  });

  it('refuses a block id that is not one of the Event’s active blocks', () => {
    expect(() =>
      propose({
        blocks: [
          {
            id: '33333333-3333-4333-8333-333333333339' as EventTimeBlockId,
            label: 'Service',
            start: 13,
            end: 17,
          },
        ],
      }),
    ).toThrow(NotFoundError);
  });
});
