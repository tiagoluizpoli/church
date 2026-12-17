import type { AnyCondition } from './permission-catalog.types';

export interface ToFieldQueryInput {
  permission: string;
  expected: unknown;
}

export interface ToConditionQueryInput {
  permission: string;
  condition: AnyCondition;
}

/** One CASL operator and its value. */
export type FieldQuery = Readonly<Record<string, unknown>>;

export type ConditionQuery = Readonly<Record<string, FieldQuery>>;
