import {
  type ConditionsMatcher,
  createMongoAbility,
  type MongoAbility,
  type MongoQuery,
  mongoQueryMatcher,
} from '@casl/ability';
import type {
  CaslPermissionAccessOptions,
  HeldPermission,
} from './casl-permission-access.types';
import type { HeldCondition } from './condition';
import { toConditionQuery } from './condition-query';
import { toHeldCondition } from './held-condition';
import type {
  CheckPermissionInput,
  ConditionsForInput,
  PermissionAccess,
  RequireAnywhereInput,
  ToRulesInput,
} from './permission-access';
import type { RoleSource } from './permission-module';
import { PermissionNotHeldError } from './permission-not-held-error';
import { type PermissionRules, RULES_VERSION } from './permission-rules';

/** CASL's subject type. Every record has this one: the permission is the action. */
const RECORD = 'record';

const isFieldValue = (value: unknown): boolean =>
  value === null || (value !== undefined && typeof value !== 'object');

/**
 * CASL reads a field the record leaves out as empty, and a list as any of its
 * items. Here neither ever matches.
 */
const matchWholeRecords: ConditionsMatcher<MongoQuery> = (conditions) => {
  const fields = Object.keys(conditions);
  const matches = mongoQueryMatcher(conditions);
  return (record) =>
    fields.every((field) => isFieldValue(record[field])) && matches(record);
};

export class CaslPermissionAccess<TRecords>
  implements PermissionAccess<TRecords>
{
  private readonly ability: MongoAbility;
  private readonly held: readonly HeldPermission[];

  constructor({ granted }: CaslPermissionAccessOptions) {
    this.held = granted.flatMap(
      ({ permission, condition: declared, source }) => {
        const condition = toHeldCondition({ permission, condition: declared });
        return condition ? [{ permission, condition, source }] : [];
      },
    );
    const rules = this.held.map(({ permission, condition }) => ({
      action: permission,
      subject: RECORD,
      conditions: toConditionQuery(condition),
    }));
    this.ability = createMongoAbility(rules, {
      conditionsMatcher: matchWholeRecords,
      // Never read from the record, which could carry a tag of its own.
      detectSubjectType: () => RECORD,
    });
  }

  can<TPermission extends keyof TRecords>({
    permission,
    record,
  }: CheckPermissionInput<TRecords, TPermission>): boolean {
    // A copy is always an object, so a bare type name, which CASL answers with
    // "some record would pass", can never reach it.
    const copy = { ...(record as object) };
    return this.ability.can(permission as string, copy);
  }

  conditionsFor({
    permission,
  }: ConditionsForInput<keyof TRecords>): readonly HeldCondition[] {
    return this.held
      .filter((held) => held.permission === permission)
      .map(({ condition }) => condition);
  }

  toRules({ scopeId }: ToRulesInput): PermissionRules {
    const namesOf = (source: RoleSource): string[] => [
      ...new Set(
        this.held
          .filter((held) => held.source === source)
          .map(({ permission }) => permission),
      ),
    ];
    return {
      version: RULES_VERSION,
      scopeId,
      held: namesOf('grant').map((permission) => ({
        permission,
        conditions: this.conditionsFor({
          permission: permission as keyof TRecords,
        }),
      })),
      own: namesOf('fact'),
    };
  }

  requireAnywhere({ permission }: RequireAnywhereInput<keyof TRecords>): void {
    const name = permission as string;
    if (!this.ability.can(name, RECORD)) {
      throw new PermissionNotHeldError({ permission: name });
    }
  }
}
