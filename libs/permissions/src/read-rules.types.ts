import type { GrantedPermission } from './casl-permission-access.types';

export interface ReadRulesInput {
  /** Whatever arrived, or nothing. */
  rules: unknown;
  /** The scope being looked at; rules made for another one count for nothing. */
  scopeId: string;
}

export interface ReadRulesResult {
  granted: readonly GrantedPermission[];
  own: ReadonlySet<string>;
}

export interface ReadExactlyInput<TKey extends string> {
  value: unknown;
  keys: readonly TKey[];
}
