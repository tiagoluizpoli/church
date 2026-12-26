import type {
  EventBlockChange,
  EventEditorCycleRange,
  EventEditorErrors,
  EventEditorFormState,
  EventFieldChange,
  EventSaveRefusal,
} from './event-editor.utils';

export interface UseEventFormInput {
  cycleId: string;
  save: (form: EventEditorFormState) => Promise<string>;
  successMessage: string;
  initialForm: () => EventEditorFormState;
  cycle: EventEditorCycleRange;
  timeZone: string;
}

export interface RemoveEventBlockInput {
  blockKey: string;
}

export interface EventEditorFields {
  form: EventEditorFormState;
  errors: EventEditorErrors;
  refusal: EventSaveRefusal | null;
  canSave: boolean;
  timeZone: string;
  onEventChange: (change: EventFieldChange) => void;
  onBlockChange: (change: EventBlockChange) => void;
  onRemoveBlock: (input: RemoveEventBlockInput) => void;
  onAddBlock: () => void;
}

export interface UseEventFormResult {
  form: EventEditorFormState;
  pending: boolean;
  onSave: () => void;
  fields: EventEditorFields;
}
