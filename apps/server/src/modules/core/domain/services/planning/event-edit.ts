import { NotFoundError } from '@lunalabs/building-blocks';
import { compareInstants } from '@lunalabs/time';
import type { EventTimeBlock } from '../../entities/event-time-block';
import { EditWindowClosedError } from '../../errors/edit-window-closed';
import { TimeInPastError } from '../../errors/time-in-past';
import type {
  ChangedInstant,
  EditedBlockBounds,
  EditProposal,
  ProposeEditInput,
} from './event-edit.types';
import { assertEventGraph } from './event-graph';

/**
 * Computes an edit of an open Event: allowed until the Event ends (a running
 * Event included), every new or changed time is in the future (a past one
 * may only stay as stored), the proposal passes the final-graph rules and every
 * named block is one of the Event's active blocks. Pure: reads nothing persisted.
 */
export function proposeEdit({
  event,
  eventTimeBlocks,
  proposed,
  now,
  cycle,
  timeZone,
}: ProposeEditInput): EditProposal {
  if (compareInstants({ left: now, right: event.end }) >= 0) {
    throw new EditWindowClosedError();
  }

  const active = eventTimeBlocks.filter(({ status }) => status === 'active');
  const activeById = new Map(active.map((block) => [block.id, block]));
  for (const { id } of proposed.eventTimeBlocks) {
    if (id !== undefined && !activeById.has(id)) {
      throw new NotFoundError(`EventTimeBlock not found: ${id}`);
    }
  }
  assertEventGraph({ graph: proposed, cycle, timeZone });

  const isPast = ({ previous, proposed: instant }: ChangedInstant) =>
    previous !== instant && compareInstants({ left: instant, right: now }) <= 0;
  const changed: ChangedInstant[] = [
    { previous: event.start, proposed: proposed.start },
    { previous: event.end, proposed: proposed.end },
    ...proposed.eventTimeBlocks.flatMap(({ id, startTime, endTime }) => {
      const stored = id ? activeById.get(id) : undefined;
      return [
        { previous: stored?.startTime, proposed: startTime },
        { previous: stored?.endTime, proposed: endTime },
      ];
    }),
  ];
  if (changed.some(isPast)) {
    throw new TimeInPastError();
  }

  const keptIds = new Set(proposed.eventTimeBlocks.map(({ id }) => id));
  const dropped = active.filter(({ id }) => !keptIds.has(id));

  const boundsOf = ({ startTime, endTime }: EventTimeBlock) => ({
    start: startTime,
    end: endTime,
  });
  return {
    previousEvent: { start: event.start, end: event.end },
    proposedEvent: { start: proposed.start, end: proposed.end },
    eventTimeBlocks: [
      ...proposed.eventTimeBlocks.map<EditedBlockBounds>((block) => {
        const stored = block.id ? activeById.get(block.id) : undefined;
        return {
          eventTimeBlockId: block.id,
          label: block.label,
          change: stored ? 'kept' : 'added',
          previous: stored ? boundsOf(stored) : undefined,
          proposed: { start: block.startTime, end: block.endTime },
        };
      }),
      ...dropped.map<EditedBlockBounds>((block) => ({
        eventTimeBlockId: block.id,
        label: block.label,
        change: 'dropped',
        previous: boundsOf(block),
        proposed: undefined,
      })),
    ],
  };
}
