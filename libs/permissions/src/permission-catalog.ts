import { CaslPermissionAccess } from './casl-permission-access';
import type { PermissionAccess } from './permission-access';
import type {
  AccessForInput,
  AnyHeldRole,
  AnyRoleDeclaration,
  BuildBundleInput,
  Bundle,
  BundledPermission,
  FindDeclaredInput,
  KeepPermission,
  MayHoldInput,
  MergeDeclarationsInput,
  PermissionCatalogOptions,
} from './permission-catalog.types';
import type { PermissionDeclaration } from './permission-module';

/** One declaration per name: a second one could quietly widen the first. */
function mergeDeclarations<TDeclaration>({
  declarations,
}: MergeDeclarationsInput<TDeclaration>): ReadonlyMap<string, TDeclaration> {
  const merged = new Map<string, TDeclaration>();
  for (const [name, declaration] of declarations.flatMap(Object.entries)) {
    if (merged.has(name)) throw new Error(`${name} is declared twice`);
    merged.set(name, declaration);
  }
  return merged;
}

function findDeclared<TDeclaration>({
  declared,
  name,
}: FindDeclaredInput<TDeclaration>): TDeclaration {
  const declaration = declared.get(name);
  if (!declaration) {
    throw new Error(`${name} is held or given but never declared`);
  }
  return declaration;
}

const keepEvery: KeepPermission = () => true;

const mayHold = ({ role, source, permission }: MayHoldInput): boolean =>
  permission.source === source && !permission.withheldFrom?.includes(role);

/**
 * Every permission and role of the modules it is given. A declaration that
 * would give a role more than it may hold throws here, at start-up, so it never
 * answers anybody. `THeldRole` is the `HeldRole` of every module's roles.
 */
export class PermissionCatalog<TRecords, THeldRole extends AnyHeldRole> {
  /** Every permission by name, with its kind. */
  readonly permissions: ReadonlyMap<string, PermissionDeclaration>;
  private readonly bundles: ReadonlyMap<string, Bundle>;

  constructor({ modules }: PermissionCatalogOptions) {
    const permissions = mergeDeclarations({
      declarations: modules.map((module) => module.permissions),
    });
    const roles = mergeDeclarations<AnyRoleDeclaration>({
      declarations: modules.map((module) => module.roles),
    });
    for (const role of modules.flatMap(({ holds }) => Object.keys(holds))) {
      findDeclared({ declared: roles, name: role });
    }
    this.permissions = permissions;
    this.bundles = new Map(
      [...roles].map(([role, declaration]) => [
        role,
        this.buildBundle({ role, declaration, modules }),
      ]),
    );
  }

  /**
   * What a person holding these roles may do. Their permissions add up; no
   * role, or one no module declares, gives nothing. `keep`, when given, leaves
   * out each permission it says no to.
   */
  accessFor({
    heldRoles,
    keep = keepEvery,
  }: AccessForInput<THeldRole>): PermissionAccess<TRecords> {
    const { permissions } = this;
    const kept = ({ permission: name }: BundledPermission): boolean => {
      const declaration = findDeclared({ declared: permissions, name });
      return keep({ name, declaration });
    };
    const granted = heldRoles.flatMap(({ role, facts }) =>
      (this.bundles.get(role) ?? [])
        .filter(kept)
        .flatMap(({ permission, source, conditionsFor }) =>
          conditionsFor(facts as never).map((condition) => ({
            permission,
            source,
            condition,
          })),
        ),
    );
    return new CaslPermissionAccess({ granted });
  }

  private buildBundle({
    role,
    declaration: { source, everyPermission },
    modules,
  }: BuildBundleInput): Bundle {
    const stated = modules.flatMap(({ holds }) =>
      Object.entries(holds[role] ?? {}).map(([permission, conditionsFor]) => ({
        permission,
        // A role only holds permissions of its own source: checked below.
        source,
        conditionsFor,
      })),
    );
    for (const { permission: name } of stated) {
      const permission = findDeclared({ declared: this.permissions, name });
      if (!mayHold({ role, source, permission })) {
        throw new Error(
          `${role} may not hold ${name}: it is not a "${permission.source}" role, or the permission is withheld from it`,
        );
      }
    }
    if (!everyPermission) return stated;
    const statedNames = new Set(stated.map(({ permission }) => permission));
    const derived = [...this.permissions]
      .filter(
        ([name, permission]) =>
          !statedNames.has(name) && mayHold({ role, source, permission }),
      )
      .map(([permission]) => ({
        permission,
        source,
        conditionsFor: everyPermission,
      }));
    return [...stated, ...derived];
  }
}
