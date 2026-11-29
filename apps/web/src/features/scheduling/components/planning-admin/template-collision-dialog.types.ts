import type { PrecedenceAnswer } from './precedence-answer-radios';
import type { CreateEventTemplate409 } from '@/infrastructure/api/churchAPI.schemas';

export interface TemplateCollisionAnswerInput {
  otherTemplateId: string;
  answer: PrecedenceAnswer;
}

export interface TemplateCollisionDialogProps {
  /**
   * The pairs the server could not save without an answer; empty closes the
   * dialog. Only the save's own 409 lists them, not the Active Church hook's.
   */
  collisions: NonNullable<
    Exclude<
      CreateEventTemplate409,
      { error: 'ACTIVE_CHURCH_SELECTION_REQUIRED' }
    >['collisions']
  >;
  answers: Record<string, PrecedenceAnswer>;
  pending: boolean;
  onAnswer: (input: TemplateCollisionAnswerInput) => void;
  onConfirm: () => void;
  onCancel: () => void;
}
