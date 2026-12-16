import {
  addMilliseconds,
  compareInstants,
  fromDate,
  now,
} from '@lunalabs/time';
import { UndoKey } from '../domain/branded-ids/undo-key';
import type {
  CancelUndoWindowInput,
  IUndoWindows,
  UndoWindow,
  UndoWindowsDependencies,
} from '../domain/contracts/application/undo-window';
import type { OutboxRepository } from '../domain/contracts/infrastructure/outbox.repository';
import { UndoWindowClosedError } from '../domain/errors/undo-window-closed';

/**
 * The shared undo window (UI: Desfazer). An undoable action starts one, holds
 * its Notifications under it (`IChurchNotifications.enqueue`'s `hold`) and
 * answers with it; the feature's own undo endpoint reverts its change and
 * cancels the window in the same transaction.
 */
export class UndoWindows implements IUndoWindows {
  private readonly outboxRepository: OutboxRepository;
  private readonly lengthMs: number;

  constructor({ outboxRepository, config }: UndoWindowsDependencies) {
    this.outboxRepository = outboxRepository;
    this.lengthMs = config.undoWindow.lengthMs;
  }

  start(): UndoWindow {
    return {
      undoKey: UndoKey.from(crypto.randomUUID()),
      endsAt: addMilliseconds({ instant: now(), milliseconds: this.lengthMs }),
    };
  }

  async cancel({ tx, window }: CancelUndoWindowInput): Promise<void> {
    const { undoKey, endsAt } = window;
    // Locked first: a drain that claims a row after this waits, then finds it gone.
    const rows = await this.outboxRepository.lockByUndoKey({ undoKey, tx });
    const current = now();
    const ended = (instant: typeof endsAt) =>
      compareInstants({ left: instant, right: current }) <= 0;
    // The rows' own due time bounds the window too, whatever end the caller holds.
    const closed =
      ended(endsAt) ||
      rows.some(
        (row) =>
          row.status !== 'pending' ||
          ended(fromDate({ date: row.scheduledFor })),
      );
    if (closed) throw new UndoWindowClosedError();
    await this.outboxRepository.deletePendingByUndoKey({ undoKey, tx });
  }
}
