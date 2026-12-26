import type { PrecedenceAnswer } from './precedence-answer-radios.types';

export interface TemplatePrecedenceListProps {
  templateId: string;
}

export interface ChangeInput {
  otherTemplateId: string;
  answer: PrecedenceAnswer;
}
