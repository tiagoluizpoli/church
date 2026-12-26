import type { FieldRequirement, HeldCondition } from './condition';
import type { ConditionQuery, FieldQuery } from './condition-query.types';

/** The only two CASL operators a condition turns into. */
const EQUALS = '$eq';
const ONE_OF = '$in';

function toFieldQuery(requirement: FieldRequirement): FieldQuery {
  if (typeof requirement !== 'object') return { [EQUALS]: requirement };
  return 'in' in requirement
    ? { [ONE_OF]: requirement.in }
    : { [EQUALS]: null };
}

/** A condition as CASL reads it. */
export function toConditionQuery(condition: HeldCondition): ConditionQuery {
  return Object.fromEntries(
    Object.entries(condition).map(([field, requirement]) => [
      field,
      toFieldQuery(requirement),
    ]),
  );
}
