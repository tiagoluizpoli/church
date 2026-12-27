import type { ReactNode } from 'react';

export interface SaveInput {
  name: string;
}

export interface NameFormState {
  /** A save is pending. */
  pending: boolean;
  /** The name differs from the saved one. */
  isChanged: boolean;
}

export interface MinistryNameFormProps {
  initialName: string;
  /** Rejects to keep the form open with the typed name and the refusal shown. */
  onSave: (input: SaveInput) => Promise<unknown>;
  /** Submit and cancel controls. */
  renderActions: (state: NameFormState) => ReactNode;
  autoFocus?: boolean;
}
