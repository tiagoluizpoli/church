import type { ReadRulesInput } from './read-rules.types';

export type RulesAccessOptions = ReadRulesInput;

/**
 * The answer to "do they hold it anywhere?". Not a boolean, so it can't be
 * passed on as an answer about a record; `null` is the no, so an `if` still
 * reads it right.
 */
export type HeldAnywhere = 'somewhere' | null;

export interface HeldAnywhereInput<TPermission> {
  permission: TPermission;
}
