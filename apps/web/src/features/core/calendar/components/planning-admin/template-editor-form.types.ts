import type { TemplateFormState } from './planning-admin.types';
import type { RecurrenceChangeInput } from './recurrence-editor';
import type { TemplateTimeBlockRowProps } from './template-time-block-row';

export interface NameChangeInput {
  name: string;
}

/** Everything the editor renders and reports, independent of which page owns
 * its state. */
export interface TemplateEditorFormProps {
  form: TemplateFormState;
  /** Whether the form is saving an existing template or creating a new one. */
  mode: 'create' | 'edit';
  canSave: boolean;
  pending: boolean;
  nameError?: string;
  /** A save refusal that has no field of its own. */
  formError?: string;
  onNameChange: (input: NameChangeInput) => void;
  onRecurrenceChange: (input: RecurrenceChangeInput) => void;
  onBlockChange: TemplateTimeBlockRowProps['onBlockChange'];
  onRemoveBlock: TemplateTimeBlockRowProps['onRemoveBlock'];
  onAddBlock: () => void;
  onSave: () => void;
}

/** What a create or edit hook hands the editor. */
export type TemplateEditorState = TemplateEditorFormProps;

/** The draft fields shared by both hooks, before mode and save are added. */
export type TemplateEditorFields = Omit<
  TemplateEditorState,
  'mode' | 'pending' | 'onSave'
>;

export interface TemplateEditorFooterProps
  extends Pick<
    TemplateEditorFormProps,
    'mode' | 'canSave' | 'pending' | 'onSave'
  > {
  onCancel: () => void;
}
