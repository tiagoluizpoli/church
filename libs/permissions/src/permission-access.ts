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

/** What one person may do; ask it about as many records as needed. */
export interface PermissionAccess<TRecords> {
  /** May this person do this to this very record? Anything unknown is "no". */
  can<TPermission extends keyof TRecords>(
    input: CheckPermissionInput<TRecords, TPermission>,
  ): boolean;

  /**
   * The one question without a record: could this person do it to any record at
   * all? It returns nothing and throws `PermissionNotHeldError`, so it can
   * never stand for a "yes" about the record in hand.
   */
  requireAnywhere(input: RequireAnywhereInput<keyof TRecords>): void;
}
