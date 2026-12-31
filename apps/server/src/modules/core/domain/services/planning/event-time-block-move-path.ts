import { compareInstants } from '@lunalabs/time';
import type {
  EventTimeBlockMovePath,
  EventTimeBlockMovePathInput,
} from './event-time-block-move-path.types';

/**
 * The path a rescheduled block shows. The as-opened time is the first move's
 * previous value, or the current time when nothing was recorded.
 */
export function eventTimeBlockMovePath({
  currentStart,
  currentEnd,
  moves,
}: EventTimeBlockMovePathInput): EventTimeBlockMovePath {
  const [first] = moves;
  const asOpened = first
    ? { start: first.previousStart, end: first.previousEnd }
    : { start: currentStart, end: currentEnd };
  const steps = [
    asOpened,
    ...moves.map(({ newStart, newEnd }) => ({ start: newStart, end: newEnd })),
  ];
  const moved =
    compareInstants({ left: asOpened.start, right: currentStart }) !== 0 ||
    compareInstants({ left: asOpened.end, right: currentEnd }) !== 0;
  return { moved, steps };
}
