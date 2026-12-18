import type { HeldCondition } from './condition';
import type { PermissionRules } from './permission-rules';

export interface CheckPermissionInput<
  TRecords,
  TPermission extends keyof TRecords,
> {
  permission: TPermission;
  record: TRecords[TPermission];
}

export interface RequireAnywhereInput<TPermission> {
  permission: TPermission;
}

export interface ConditionsForInput<TPermission> {
  permission: TPermission;
}

export interface ToRulesInput {
  /** The scope this access was asked in, for the reader to compare. */
  scopeId: string;
}

/** What one person may do; ask it about as many records as needed. */
export interface PermissionAccess<TRecords> {
  /** May this person do this to this very record? Anything unknown is "no". */
  can<TPermission extends keyof TRecords>(
    input: CheckPermissionInput<TRecords, TPermission>,
  ): boolean;

  /**
   * Where this person holds it, to write a list's query from: a record passes
   * when any one condition matches. None is nobody, so an empty list must filter
   * everything out, never nothing.
   */
  conditionsFor(
    input: ConditionsForInput<keyof TRecords>,
  ): readonly HeldCondition[];

  /**
   * The one question without a record: could this person do it to any record at
   * all? It returns nothing and throws `PermissionNotHeldError`, so it can
   * never stand for a "yes" about the record in hand.
   */
  requireAnywhere(input: RequireAnywhereInput<keyof TRecords>): void;

  /** The same answers as plain JSON, for `RulesAccess` to read elsewhere. */
  toRules(input: ToRulesInput): PermissionRules;
}
