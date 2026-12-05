export interface ShowUndoToastInput {
  /** What the change did, e.g. "Ana saiu e Bruno entrou." */
  message: string;
  /** Who gets a notice when the window ends, by the name people know them; empty: nobody. */
  recipients: string[];
  /** The undoable action's `endsAt`, from the server: the toast lasts until then. */
  endsAt: string;
  /** Calls the feature's own undo endpoint with the action's `undoKey`. */
  onUndo: () => void;
}

export interface UndoToastNoticeProps {
  recipients: string[];
  endsAt: string;
}
