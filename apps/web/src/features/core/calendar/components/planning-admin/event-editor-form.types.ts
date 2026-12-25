import type { Instant } from '@lunalabs/time';
import type { ReactNode } from 'react';
import type {
  EventBlockErrors,
  EventEditorBlock,
  EventSaveRefusal,
} from './event-editor.utils';
import type { EventEditorFields } from './use-event-form.types';

export interface EventEditorFormProps extends EventEditorFields {
  pending: boolean;
  onSave: () => void;
  /** Rendered beside Save (e.g. Cancel). */
  actions?: ReactNode;
}

/** What a create or edit hook hands the editor. */
export type EventEditorState = Omit<EventEditorFormProps, 'actions'>;

export interface FieldErrorProps {
  id: string;
  message: string | undefined;
}

export interface EventInstantFieldProps {
  id: string;
  label: string;
  value: Instant;
  timeZone: string;
  error: string | undefined;
  onChange: (value: Instant) => void;
}

export interface RowErrorsInput {
  index: number;
  clientErrors: EventBlockErrors | undefined;
  refusal: EventSaveRefusal | null;
}

export interface EventBlockRowProps {
  block: EventEditorBlock;
  index: number;
  totalBlocks: number;
  errors: EventBlockErrors;
  timeZone: string;
  onBlockChange: EventEditorFields['onBlockChange'];
  onRemoveBlock: EventEditorFields['onRemoveBlock'];
}
