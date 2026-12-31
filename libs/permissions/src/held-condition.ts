import type { FieldRequirement, HeldCondition } from './condition';
import type {
  ToHeldConditionInput,
  ToRequirementInput,
} from './held-condition.types';

const FIELD_NAME = /^[a-zA-Z]\w*$/;

/**
 * The engine reads a `$` as an operator and a dot as a path, and takes a name
 * every object inherits, such as `constructor`, for an operator of its own.
 */
const isFieldName = (name: string): boolean =>
  FIELD_NAME.test(name) && !(name in Object.prototype);

const isValue = (value: unknown): value is string | number | boolean =>
  ['string', 'number', 'boolean'].includes(typeof value);

const malformed = (permission: string): Error =>
  new Error(`${permission} has a condition the library cannot hold`);

function toRequirement({
  permission,
  expected,
}: ToRequirementInput): FieldRequirement {
  if (isValue(expected)) return expected;
  if (typeof expected !== 'object' || expected === null) {
    throw malformed(permission);
  }
  const [word, ...others] = Object.entries(expected);
  // A second word would be ignored, and could have narrowed the first.
  if (!word || others.length > 0) throw malformed(permission);
  const [name, value] = word;
  if (name === 'isEmpty' && value === true) return { isEmpty: true };
  if (name === 'in' && Array.isArray(value) && value.every(isValue)) {
    return { in: value };
  }
  throw malformed(permission);
}

/**
 * A condition in one of the three forms of `Condition`, or null for one that can
 * match nothing. Anything else throws: the engine takes a condition without
 * fields as "always", and a missing value as "the field is missing".
 */
export function toHeldCondition({
  permission,
  condition,
}: ToHeldConditionInput): HeldCondition | null {
  if (typeof condition !== 'object' || condition === null) {
    throw malformed(permission);
  }
  const fields = Object.entries(condition).map(([field, expected]) => {
    if (!isFieldName(field)) throw malformed(permission);
    return [field, toRequirement({ permission, expected })] as const;
  });
  if (fields.length === 0) throw malformed(permission);
  const matchesNothing = fields.some(
    ([, requirement]) =>
      typeof requirement === 'object' &&
      'in' in requirement &&
      requirement.in.length === 0,
  );
  return matchesNothing ? null : Object.fromEntries(fields);
}
