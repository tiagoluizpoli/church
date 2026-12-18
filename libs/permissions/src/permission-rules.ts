import type { HeldCondition } from './condition';

/** Raised when the shape below changes: a reader refuses any other. */
export const RULES_VERSION = 1;

/** One permission and every place it is held. */
export interface HeldPermissionRule {
  permission: string;
  conditions: readonly HeldCondition[];
}

/**
 * What one person may do in one scope, finished and as plain JSON, for a reader
 * that can't see the catalog, such as a browser (`RulesAccess`).
 */
export interface PermissionRules {
  version: typeof RULES_VERSION;
  /** The scope the rules were made for; the app's, and opaque here. */
  scopeId: string;
  held: readonly HeldPermissionRule[];
  /**
   * Permissions that follow a fact about the person, over their own records. By
   * name only: the condition would say who the person is.
   */
  own: readonly string[];
}
