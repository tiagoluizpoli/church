import { DomainError } from '@lunalabs/building-blocks';

/**
 * The undo window has ended, or one of its held Notifications already left
 * for delivery: the change can no longer be taken back, and nothing is undone.
 */
export class UndoWindowClosedError extends DomainError {
  readonly code = 'UNDO_WINDOW_CLOSED' as const;

  constructor() {
    super('The undo window has ended; the change can no longer be undone');
  }
}
