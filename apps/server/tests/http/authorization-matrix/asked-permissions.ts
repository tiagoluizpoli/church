import { vi } from 'vitest';
import type { PersonaKey } from './personas';
import { permissionCatalog } from '@/main/di/permission-catalog';
import { billingOperations } from '@/modules/billing/domain/permissions/billing-operations';
import { coreOperations } from '@/modules/core/domain/permissions/core-operations';
import type { OperationDeclarations } from '@/modules/core/domain/permissions/operation-declaration';
import { schedulingOperations } from '@/modules/scheduling/domain/permissions/scheduling-operations';

/** Every Module's declarations; an operation missing here fails the check. */
const declarations: OperationDeclarations<string> = {
  ...coreOperations,
  ...schedulingOperations,
  ...billingOperations,
};

/**
 * Refused before any permission is asked: signed out, in no Church, or with a
 * session that names a Church they left. Every other persona has an Active
 * Church, so their request must reach the check.
 */
const REFUSED_BEFORE_ASKING: readonly PersonaKey[] = [
  'signedOut',
  'noChurch',
  'staleMembership',
];

export interface AskedPermissions {
  /** What was asked since the last call, and starts over. */
  take(): string[];
}

/** Watches the catalog the composition root injects, from outside the app. */
export function recordAskedPermissions(): AskedPermissions {
  const asked = new Set<string>();
  const accessFor = permissionCatalog.accessFor.bind(permissionCatalog);
  vi.spyOn(permissionCatalog, 'accessFor').mockImplementation((input) => {
    const access = accessFor(input);
    return {
      can: (question) => {
        asked.add(question.permission);
        return access.can(question);
      },
      conditionsFor: (question) => {
        asked.add(question.permission);
        return access.conditionsFor(question);
      },
      toRules: (input) => access.toRules(input),
      requireAnywhere: (question) => {
        asked.add(question.permission);
        access.requireAnywhere(question);
      },
    };
  });
  return {
    take: () => {
      const taken = [...asked];
      asked.clear();
      return taken;
    },
  };
}

export interface CheckDeclarationInput {
  /** The operationId, or `METHOD /path` for a route without one. */
  operation: string;
  persona: PersonaKey;
  asked: readonly string[];
}

/**
 * Why what one request asked contradicts its operation's declaration, or null.
 * An operation with a permission asks it for every persona with an Active
 * Church, so none passes because no request reached the check.
 */
export function findFalseDeclaration({
  operation,
  persona,
  asked,
}: CheckDeclarationInput): string | null {
  const declaration = declarations[operation];
  if (!declaration) return `${operation} has no declaration`;
  const heard = asked.length > 0 ? asked.join(', ') : 'nothing';
  if ('noPermission' in declaration) {
    return asked.length === 0
      ? null
      : `${operation} is declared to need no permission, but asked ${heard}`;
  }
  const { permission } = declaration;
  if (REFUSED_BEFORE_ASKING.includes(persona)) {
    return asked.length === 0
      ? null
      : `${operation} asked ${heard} for ${persona}, who is in no Active Church`;
  }
  return asked.includes(permission)
    ? null
    : `${operation} is declared as ${permission}, but asked ${heard}`;
}
