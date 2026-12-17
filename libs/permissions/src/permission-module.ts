import type { ConditionsFor } from './condition';

/** `read` only looks; `change` writes. An app gates the two apart. */
export type PermissionKind = 'read' | 'change';

/**
 * Where a role comes from, and so which permissions it may hold: `grant` is
 * given by someone and stored; `fact` follows something true about the person,
 * such as being a record's own subject. The two never mix: no grant, however
 * high, makes a person the subject of somebody's own record.
 */
export type RoleSource = 'grant' | 'fact';

/**
 * A module's words. `records` maps each permission, named `module:thing.action`,
 * to the record it is checked against; `roles` maps each role to the facts that
 * say where a person holds it. Both are the app's: the library reads neither.
 */
export interface AccessVocabulary {
  records: object;
  roles: object;
}

export interface PermissionDeclaration<TRole = string> {
  kind: PermissionKind;
  /** The only kind of role that may hold it. */
  source: RoleSource;
  /** Roles with `everyPermission` that don't get this one. */
  withheldFrom?: readonly TRole[];
}

/** The fields every record of the vocabulary has. */
type SharedFields<TRecords> = Pick<
  TRecords[keyof TRecords],
  keyof TRecords[keyof TRecords]
>;

export interface RoleDeclaration<TFacts, TRecords> {
  source: RoleSource;
  /**
   * The role holds every permission of its source, of every module, where these
   * conditions match. An entry in `holds` replaces it for that permission.
   */
  everyPermission?: ConditionsFor<TFacts, SharedFields<TRecords>>;
}

/**
 * What one module declares: its permissions, the roles it owns, and what it
 * adds to any role, its own or another module's. `TKnown` is everything it may
 * name in `holds`: its own words plus those of the modules it builds on.
 */
export interface PermissionModule<
  TOwn extends AccessVocabulary,
  TKnown extends AccessVocabulary = TOwn,
> {
  permissions: {
    readonly [TPermission in keyof TOwn['records']]: TPermission extends `${string}:${string}`
      ? PermissionDeclaration<keyof TKnown['roles'] & string>
      : never;
  };
  roles: {
    readonly [TRole in keyof TOwn['roles']]: RoleDeclaration<
      TOwn['roles'][TRole],
      TOwn['records']
    >;
  };
  holds: {
    readonly [TRole in keyof TKnown['roles']]?: {
      readonly [TPermission in keyof TKnown['records']]?: ConditionsFor<
        TKnown['roles'][TRole],
        TKnown['records'][TPermission]
      >;
    };
  };
}
