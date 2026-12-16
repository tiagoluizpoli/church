import type { AppConfig } from '@church/app-config';
import type { Instant } from '@lunalabs/time';
import type { UndoKey } from '../../branded-ids/undo-key';
import type { OutboxRepository } from '@/modules/core/domain/contracts/infrastructure/outbox.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

/**
 * The undo window (UI: Desfazer) of one reversible change: every undoable
 * action answers with it. Its Notifications are held until `endsAt`; an undo
 * before then cancels them by `undoKey`, so nobody is ever told.
 */
export interface UndoWindow {
  undoKey: UndoKey;
  /** When the held Notifications become due and the change can no longer be undone. */
  endsAt: Instant;
}

export interface CancelUndoWindowInput {
  /** The undo's own transaction: a refusal rolls all of it back. */
  tx: TransactionContext;
  /** The window as the action answered it; the feature keeps it with its change. */
  window: UndoWindow;
}

export interface IUndoWindows {
  /** Opens a window of the configured length from now. Writes nothing. */
  start(): UndoWindow;

  /**
   * Removes the window's held Notifications inside the caller's transaction.
   * Throws `UndoWindowClosedError` (rolling the caller back) when the window
   * has ended or any of its rows already left pending: a Notification is
   * either never sent or the undo fails, never half.
   */
  cancel(input: CancelUndoWindowInput): Promise<void>;
}

export interface UndoWindowsDependencies {
  outboxRepository: OutboxRepository;
  config: AppConfig;
}
