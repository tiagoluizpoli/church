import type { AskedQuestion, RecordQuestionInput } from './permission-question';

/**
 * A question about one Ministry or one Volunteer. `RecordQuestionInput` admits
 * only permissions whose record is exactly that one, which TypeScript can't carry
 * through a type of question still to be named.
 */
export function recordQuestion<TQuestion extends AskedQuestion>(
  question: RecordQuestionInput<TQuestion>,
): TQuestion {
  return question as unknown as TQuestion;
}
