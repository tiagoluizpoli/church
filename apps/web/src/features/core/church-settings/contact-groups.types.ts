import type { ChurchSettingsForm } from '@/features/core/church-settings/church-settings-form.types';

export type GroupedForm = Pick<
  ChurchSettingsForm,
  'contacts' | 'socialLinks' | 'contactGroups'
>;

export interface GroupNameInput {
  name: string;
}

export interface FormInput {
  form: GroupedForm;
}

export interface RenameInput extends FormInput {
  from: string;
  to: string;
}

export interface MoveInput extends FormInput {
  name: string;
  by: -1 | 1;
}

/** A contact or Social Link row, by the group it names. */
export interface GroupedRow {
  group: string;
}

export interface MembersOfInput<T> {
  rows: T[];
  /** `null` is the ungrouped block. */
  name: string | null;
}
