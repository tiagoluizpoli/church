import type { PrecedenceAnswer } from './precedence-answer-radios';
import type { TemplateCollisionDialogProps } from './template-collision-dialog';

/** One collision answer, in the shape the save body takes. */
export interface CollisionAnswer {
  otherTemplateId: string;
  answer: PrecedenceAnswer;
}

export interface UseTemplateCollisionsResult {
  /** Answers collected so far, in the shape the save body takes. */
  precedences: CollisionAnswer[];
  /** True when the error was the collision refusal and the dialog now asks. */
  handleError: (error: unknown) => boolean;
  dialog: Omit<TemplateCollisionDialogProps, 'pending' | 'onConfirm'>;
}
