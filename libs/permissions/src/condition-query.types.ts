/** One CASL operator and its value. */
export type FieldQuery = Readonly<Record<string, unknown>>;

export type ConditionQuery = Readonly<Record<string, FieldQuery>>;
