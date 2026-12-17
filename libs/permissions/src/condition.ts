/** What a record's field may hold, so memory and SQL compare it the same way. */
export type FieldValue = string | number | boolean | null;

export interface OneOf<TValue> {
  in: readonly TValue[];
}

export interface Empty {
  isEmpty: true;
}

/**
 * What one field must be: a value, one of several, or empty. There is no
 * negative form: "not equal" differs between memory and SQL on an empty column.
 */
export type FieldCondition<TValue> = [TValue] extends [FieldValue]
  ?
      | NonNullable<TValue>
      | OneOf<NonNullable<TValue>>
      | (null extends TValue ? Empty : never)
  : never;

/** Every named field must match. It names at least one, or the catalog throws. */
export type Condition<TRecord> = {
  readonly [TField in keyof TRecord]?: FieldCondition<TRecord[TField]>;
};

/** Any one condition is enough; an empty list is nobody, never everybody. */
export type ConditionsFor<TFacts, TRecord> = (
  facts: TFacts,
) => readonly Condition<TRecord>[];
