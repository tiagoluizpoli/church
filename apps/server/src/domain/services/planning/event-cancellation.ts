import { NotFoundError } from '@lunalabs/building-blocks';
import { compareInstants } from '@lunalabs/time';
import { AdminCancellationWindowClosedError } from '../../errors/admin-cancellation-window-closed';
import { IllegalStateTransitionError } from '../../errors/illegal-state-transition';
import type {
  ResolveCancellationScopeInput,
  ResolvedCancellationScope,
} from './event-cancellation.types';

/**
 * Resolves the scope's own bounds and refuses a block of another Event (404),
 * an already-cancelled block and a scope at or after its own start: a future
 * block stays cancellable while a sibling has started. Pure.
 */
export function resolveCancellationScope({
  scope,
  event,
  eventTimeBlocks,
  now,
}: ResolveCancellationScopeInput): ResolvedCancellationScope {
  let resolved: ResolvedCancellationScope;
  if (scope.kind === 'event') {
    const activeIds = eventTimeBlocks
      .filter(({ status }) => status === 'active')
      .map(({ id }) => id);
    resolved = {
      start: event.start,
      end: event.end,
      eventTimeBlockIds: activeIds,
    };
  } else {
    const { eventTimeBlockId } = scope;
    const block = eventTimeBlocks.find(({ id }) => id === eventTimeBlockId);
    if (!block) {
      throw new NotFoundError(`EventTimeBlock not found: ${eventTimeBlockId}`);
    }
    if (block.status !== 'active') {
      throw new IllegalStateTransitionError({
        from: block.status,
        to: 'cancel',
      });
    }
    resolved = {
      start: block.startTime,
      end: block.endTime,
      eventTimeBlockIds: [block.id],
    };
  }

  if (compareInstants({ left: now, right: resolved.start }) >= 0) {
    throw new AdminCancellationWindowClosedError();
  }
  return resolved;
}
