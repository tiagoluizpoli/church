import type { GrantedPermission } from './casl-permission-access.types';
import { toHeldCondition } from './held-condition';
import { type PermissionRules, RULES_VERSION } from './permission-rules';
import type {
  ReadExactlyInput,
  ReadRulesInput,
  ReadRulesResult,
} from './read-rules.types';

const NOTHING: ReadRulesResult = { granted: [], own: new Set() };

const RULES_KEYS = ['version', 'scopeId', 'held', 'own'] as const;
const HELD_KEYS = ['permission', 'conditions'] as const;

/**
 * `module:thing.action`. The engine has bare words of its own, and one of them
 * stands for every permission.
 */
const PERMISSION_NAME = /^[^:]+:[^:]+$/;

/** The object, if these are its only keys: one it doesn't know may narrow it. */
function readExactly<TKey extends string>({
  value,
  keys,
}: ReadExactlyInput<TKey>): Record<TKey, unknown> | null {
  if (typeof value !== 'object' || value === null) return null;
  const isExact =
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key));
  return isExact ? (value as Record<TKey, unknown>) : null;
}

/** The readable conditions of one entry; each one left out only narrows. */
function readHeld(entry: unknown): GrantedPermission[] {
  const read = readExactly({ value: entry, keys: HELD_KEYS });
  if (!read) return [];
  const { permission, conditions } = read;
  if (typeof permission !== 'string' || !PERMISSION_NAME.test(permission)) {
    return [];
  }
  if (!Array.isArray(conditions)) return [];
  return conditions.flatMap((written) => {
    try {
      const condition = toHeldCondition({ permission, condition: written });
      return condition ? [{ permission, source: 'grant', condition }] : [];
    } catch {
      return [];
    }
  });
}

/** What the rules grant. It never throws: whatever it can't read is left out. */
export function readRules({ rules, scopeId }: ReadRulesInput): ReadRulesResult {
  const read = readExactly<keyof PermissionRules>({
    value: rules,
    keys: RULES_KEYS,
  });
  if (!read) return NOTHING;
  const { version, scopeId: madeFor, held, own } = read;
  const isReadable =
    version === RULES_VERSION &&
    typeof madeFor === 'string' &&
    madeFor === scopeId;
  if (!isReadable || !Array.isArray(held) || !Array.isArray(own)) {
    return NOTHING;
  }
  return {
    granted: held.flatMap(readHeld),
    own: new Set(own.filter((name) => typeof name === 'string')),
  };
}
