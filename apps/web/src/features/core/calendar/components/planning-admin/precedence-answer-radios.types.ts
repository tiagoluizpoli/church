import type { ChangeTemplatePrecedenceBodyAnswer } from '@/infrastructure/api/churchAPI.schemas';

export type PrecedenceAnswer = ChangeTemplatePrecedenceBodyAnswer;

export interface PrecedenceAnswerRadiosProps {
  /** Unique per pair, so radio ids never clash across rows. */
  idPrefix: string;
  name: string;
  value: PrecedenceAnswer | null;
  disabled?: boolean;
  onChange: (answer: PrecedenceAnswer) => void;
}
