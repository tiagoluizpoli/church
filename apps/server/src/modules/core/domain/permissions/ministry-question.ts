import type {
  MinistryQuestionInput,
  PermissionQuestion,
} from './permission-question';

/**
 * A question about one Ministry. `MinistryQuestionInput` admits only permissions
 * whose record is exactly this one, which TypeScript can't carry through a
 * record type still to be named.
 */
export function ministryQuestion<TRecords>(
  question: MinistryQuestionInput<TRecords>,
): PermissionQuestion<TRecords> {
  return question as unknown as PermissionQuestion<TRecords>;
}
