import type { PermissionDeclaration, RoleSource } from '@lunalabs/permissions';
import { z } from 'zod';
import { idSchema } from './id.dto';

export interface CallerCapabilitiesSchemaInput {
  /** Every Module's permissions by name, as the catalog declares them. */
  permissions: ReadonlyMap<string, PermissionDeclaration>;
}

interface NamesOfInput extends CallerCapabilitiesSchemaInput {
  source: RoleSource;
}

function namesOf({ permissions, source }: NamesOfInput) {
  const names = [...permissions]
    .filter(([, declaration]) => declaration.source === source)
    .map(([name]) => name);
  if (names.length === 0)
    throw new Error(`No ${source} permissions to publish`);
  return z.enum(names);
}

const fieldValueSchema = z.union([z.string(), z.number(), z.boolean()]);

/** One field of a condition: a value, one of several, or empty. */
const fieldRequirementSchema = z.union([
  fieldValueSchema,
  z.object({ in: z.array(fieldValueSchema).readonly() }),
  z.object({ isEmpty: z.literal(true) }),
]);

/**
 * The capabilities answer, with the permission names of every Module, so they
 * reach the web through the generated API client as two lists: those held under
 * conditions, and the caller's own, which are sent by name only.
 */
export function callerCapabilitiesSchema({
  permissions,
}: CallerCapabilitiesSchemaInput) {
  return z.object({
    churchId: idSchema,
    /** The caller's own Church Member id; null without a Church Membership. */
    memberId: z.string().min(1).nullable(),
    /** The Church's Modules that are on; Core and Billing are always on and never listed. */
    modulesOn: z.array(z.string()).readonly(),
    /**
     * Each Module that is on, in the same order: locked is read-only, every
     * change refused; `lockWaiting`, a Lock waits for a running time block.
     */
    moduleLocks: z.array(
      z.object({
        module: z.string(),
        locked: z.boolean(),
        lockWaiting: z.boolean(),
      }),
    ),
    rules: z.object({
      version: z.literal(1),
      scopeId: idSchema,
      // Readonly, as the library hands them out.
      held: z
        .array(
          z.object({
            permission: namesOf({ permissions, source: 'grant' }),
            conditions: z
              .array(z.record(z.string(), fieldRequirementSchema))
              .readonly(),
          }),
        )
        .readonly(),
      own: z.array(namesOf({ permissions, source: 'fact' })).readonly(),
    }),
  });
}

export type CallerCapabilitiesSchema = ReturnType<
  typeof callerCapabilitiesSchema
>;
