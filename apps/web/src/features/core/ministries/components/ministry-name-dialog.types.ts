import type { ReactNode } from 'react';
import type { MinistryNameFormProps } from './ministry-name-form.types';

export interface MinistryNameDialogProps
  extends Pick<MinistryNameFormProps, 'initialName' | 'onSave'> {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  submitLabel: string;
  /** Above the field, such as what a rename changes. */
  notice?: ReactNode;
  /** Another way out, at the far side from Cancelar and the submit. */
  otherAction?: { label: string; onClick: () => void };
}
