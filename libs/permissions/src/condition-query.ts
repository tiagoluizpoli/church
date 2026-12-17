import type {
  ConditionQuery,
  FieldQuery,
  ToConditionQueryInput,
  ToFieldQueryInput,
} from './condition-query.types';

/** The only two CASL operators a condition turns into. */
const EQUALS = '$eq';
const ONE_OF = '$in';

const isValue = (value: unknown): value is string | number | boolean =>
  ['string', 'number', 'boolean'].includes(typeof value);

const malformed = (permission: string): Error =>
  new Error(`${permission} has a condition the library cannot hold`);

function toFieldQuery({ permission, expected }: ToFieldQueryInput): FieldQuery {
  if (isValue(expected)) return { [EQUALS]: expected };
  if (typeof expected === 'object' && expected !== null) {
    if ('isEmpty' in expected && expected.isEmpty === true)
      return { [EQUALS]: null };
    if (
      'in' in expected &&
      Array.isArray(expected.in) &&
      expected.in.every(isValue)
    ) {
      return { [ONE_OF]: expected.in };
    }
  }
  throw malformed(permission);
}

/**
 * A condition as CASL reads it, or null for one that can match nothing. CASL
 * takes a condition without fields as "always", and a missing value as "the
 * field is missing", so anything but the three forms of `Condition` throws.
 */
export function toConditionQuery({
  permission,
  condition,
}: ToConditionQueryInput): ConditionQuery | null {
  const fields = Object.entries(condition).map(
    ([field, expected]) =>
      [field, toFieldQuery({ permission, expected })] as const,
  );
  if (fields.length === 0) throw malformed(permission);
  const matchesNothing = fields.some(([, query]) => {
    const values = query[ONE_OF];
    return Array.isArray(values) && values.length === 0;
  });
  return matchesNothing ? null : Object.fromEntries(fields);
}
