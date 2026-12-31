import { CaslPermissionAccess } from './casl-permission-access';
import type { CheckPermissionInput } from './permission-access';
import { readRules } from './read-rules';
import type {
  HeldAnywhere,
  HeldAnywhereInput,
  RulesAccessOptions,
} from './rules-access.types';

/**
 * What finished rules say one person may do, where the catalog can't be seen.
 * It only spares them what would be refused: the server still decides. Rules it
 * can't read answer no.
 *
 * `TRecords` maps the permissions held under conditions to their records;
 * `TOwnPermission` names the own ones, which have no record to ask about here.
 */
export class RulesAccess<TRecords, TOwnPermission extends string = never> {
  private readonly access: CaslPermissionAccess<TRecords>;
  private readonly own: ReadonlySet<unknown>;

  constructor(options: RulesAccessOptions) {
    const { granted, own } = readRules(options);
    this.access = new CaslPermissionAccess({ granted });
    this.own = own;
  }

  /** May they do this to this very record? */
  can<TPermission extends keyof TRecords>(
    input: CheckPermissionInput<TRecords, TPermission>,
  ): boolean {
    return this.access.can(input);
  }

  /**
   * Do they hold it over any record at all? For a menu or a page, never for an
   * action on one record.
   */
  heldAnywhere({
    permission,
  }: HeldAnywhereInput<keyof TRecords | TOwnPermission>): HeldAnywhere {
    if (this.own.has(permission)) return 'somewhere';
    const held = this.access.conditionsFor({
      permission: permission as keyof TRecords,
    });
    return held.length > 0 ? 'somewhere' : null;
  }
}
