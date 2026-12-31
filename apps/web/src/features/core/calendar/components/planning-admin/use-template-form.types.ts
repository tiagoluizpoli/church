import type { Dispatch, SetStateAction } from 'react';
import type { TemplateFormState } from './planning-admin.types';
import type { TemplateEditorFields } from './template-editor-form.types';
import type {
  CreateEventTemplate422,
  UpdateEventTemplate422,
} from '@/infrastructure/api/churchAPI.schemas';

export interface RemoveBlockInput {
  blockKey: string;
}

export interface SaveRefusal {
  nameError?: string;
  formError?: string;
}

export interface SaveRefusalInput {
  error: unknown;
}

export type TemplateSaveRefusalBody =
  | CreateEventTemplate422
  | UpdateEventTemplate422;

export interface UseTemplateFormInput {
  initialForm: () => TemplateFormState;
}

export interface UseTemplateFormResult {
  form: TemplateFormState;
  /** The draft differs from what the form opened with. */
  dirty: boolean;
  setRefusal: Dispatch<SetStateAction<SaveRefusal>>;
  fields: TemplateEditorFields;
}
