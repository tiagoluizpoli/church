import type { ReactNode } from 'react';

export interface SaveInput {
  name: string;
}

export interface MinistryNameFormProps {
  initialName: string;
  /** Rejects to keep the form open with the typed name and the refusal shown. */
  onSave: (input: SaveInput) => Promise<unknown>;
  /** Submit and cancel controls, given whether a save is pending. */
  renderActions: (pending: boolean) => ReactNode;
  autoFocus?: boolean;
}
