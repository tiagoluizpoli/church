import { ValidationRuleError } from '@/shared/domain/errors/validation-rule-error';

/** An availability Deadline before the Church's today: nobody could answer by it. */
export class AnswerByPastError extends ValidationRuleError {
  readonly reason = 'ANSWER_BY_PAST';

  constructor() {
    super('The availability Deadline cannot be a past day');
  }
}
