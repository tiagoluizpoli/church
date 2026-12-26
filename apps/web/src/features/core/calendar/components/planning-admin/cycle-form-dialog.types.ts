import type { CycleFormState } from './planning-admin.types';

export type CycleFormValues = CycleFormState;

export interface CycleFormSubmitInput {
  /** The name is already trimmed. */
  values: CycleFormValues;
}

export interface CycleFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  submitLabel: string;
  /** Refuses a last day before the Church's today (a new Cycle). */
  refusesEndedCycle?: boolean;
  /** Pre-fills the form; a given name counts as authored, never re-suggested. */
  initialValues?: CycleFormValues;
  /** Resolve to finish; reject to keep the dialog open with the error shown.
   * The caller closes the dialog and owns navigation and cache refresh. */
  onSubmit: (input: CycleFormSubmitInput) => Promise<void>;
}

export interface FormState {
  values: CycleFormValues;
  nameAuthored: boolean;
}

export interface SubmitFailure {
  message: string;
  conflicts: string[];
  /** Every Event an edited range would exclude, each one named. */
  outsideEvents: string[];
}

export interface InitialFormInput {
  initialValues: CycleFormValues | undefined;
}
