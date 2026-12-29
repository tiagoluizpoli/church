import type { ContactForm } from '@/features/core/church-settings/church-settings-form.types';

export interface UpdateInput {
  key: string;
  changes: Partial<ContactForm>;
}

export interface MoveInput {
  index: number;
  offset: number;
}

export interface ContactsSectionProps {
  contacts: ContactForm[];
  /** The existing Contact Groups, suggested on each row. */
  groups: string[];
  /** Refusals by field, e.g. `contacts.1.value`. */
  errors: Record<string, string>;
  onChange: (contacts: ContactForm[]) => void;
}

export interface ContactDialogProps {
  /** Absent while a contact is being added. */
  contact: ContactForm | undefined;
  groups: string[];
  /** Refusals of this row by field name, e.g. `value`. */
  errors: Record<string, string>;
  onCancel: () => void;
  onConfirm: (contact: ContactForm) => void;
}

export interface RowErrorsInput {
  errors: Record<string, string>;
  index: number;
}
