import type { PermissionDeclaration, RoleSource } from './permission-module';

export type AnyCondition = Readonly<Record<string, unknown>>;

/** `never` facts: the catalog passes on the facts that came with the role. */
export type AnyConditionsFor = (facts: never) => readonly AnyCondition[];

export interface AnyRoleDeclaration {
  source: RoleSource;
  everyPermission?: AnyConditionsFor;
}

export type AnyHeldPermissions = Readonly<Record<string, AnyConditionsFor>>;

/** A `PermissionModule` of any vocabulary. */
export interface AnyPermissionModule {
  permissions: Readonly<Record<string, PermissionDeclaration>>;
  roles: Readonly<Record<string, AnyRoleDeclaration>>;
  holds: Readonly<Record<string, AnyHeldPermissions>>;
}

export interface PermissionCatalogOptions {
  modules: readonly AnyPermissionModule[];
}

/** One permission of a role, and where the role holds it. */
export interface BundledPermission {
  permission: string;
  source: RoleSource;
  conditionsFor: AnyConditionsFor;
}

export type Bundle = readonly BundledPermission[];

export interface MergeDeclarationsInput<TDeclaration> {
  declarations: Readonly<Record<string, TDeclaration>>[];
}

export interface FindDeclaredInput<TDeclaration> {
  declared: ReadonlyMap<string, TDeclaration>;
  name: string;
}

export interface MayHoldInput {
  role: string;
  source: RoleSource;
  permission: PermissionDeclaration;
}

export interface BuildBundleInput {
  role: string;
  declaration: AnyRoleDeclaration;
  modules: readonly AnyPermissionModule[];
}

export interface AnyHeldRole {
  role: string;
  facts: object;
}

/** A role a person holds, with the facts that say where. */
export type HeldRole<TRoles> = {
  [TRole in keyof TRoles & string]: { role: TRole; facts: TRoles[TRole] };
}[keyof TRoles & string];

/** One permission as a condition on access sees it. */
export interface KeptPermission {
  name: string;
  declaration: PermissionDeclaration;
}

/** Whether access includes this permission; the app's to say. */
export type KeepPermission = (permission: KeptPermission) => boolean;

export interface AccessForInput<THeldRole> {
  heldRoles: readonly THeldRole[];
  /** Leaves out every permission it says no to. With none, all are kept. */
  keep?: KeepPermission;
}
