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
  /** For a submit button outside the form. */
  id?: string;
  initialName: string;
  /** Rejects to keep the form open with the typed name and the refusal shown. */
  onSave: (input: SaveInput) => Promise<unknown>;
  /** Submit and cancel controls, when they sit in the form. */
  renderActions?: (state: NameFormState) => ReactNode;
  autoFocus?: boolean;
}
