import { isDeepStrictEqual } from 'node:util';
import type { FastifySchema } from 'fastify';
import { z } from 'zod';
import type {
  DeclareRefusalsInput,
  DeclaresRefusalInput,
  RefusalBodiesInput,
  RefusalSchema,
  UnionOptionsInput,
} from './declare-refusals.types';

function unionOptions({ declared }: UnionOptionsInput) {
  return declared instanceof z.ZodUnion
    ? [...(declared.options as z.ZodType[])]
    : [declared];
}

/** Each body the refusal admits: every code, with an empty message and issue list. */
function refusalBodies({ refusal }: RefusalBodiesInput) {
  return refusal.shape.error.options.map((code) =>
    refusal.parse({ error: code, message: '', issues: [] }),
  );
}

/** The declared schema already sends every body of the refusal unchanged. */
function declaresRefusal({ declared, refusal }: DeclaresRefusalInput): boolean {
  if (unionOptions({ declared }).includes(refusal)) return true;
  return refusalBodies({ refusal }).every((body) => {
    const encoded = declared.safeEncode(body);
    return encoded.success && isDeepStrictEqual(encoded.data, body);
  });
}

/**
 * The route's schema with each refusal a hook or the validator sends before
 * its handler runs. A declared status that would refuse or strip that body
 * (a 500, or lost `issues`) becomes a union with the refusal tried first; it
 * admits only its own codes, so every other body still reaches the route's
 * own schema.
 */
export function declareRefusals({
  schema,
  refusals,
}: DeclareRefusalsInput): FastifySchema | undefined {
  if (schema?.response === undefined) return schema;
  const response = { ...(schema.response as Record<string, z.ZodType>) };
  for (const [status, refusal] of Object.entries(refusals) as [
    string,
    RefusalSchema,
  ][]) {
    const declared = response[status];
    if (declared === undefined) continue;
    if (declaresRefusal({ declared, refusal })) continue;
    response[status] = z.union([refusal, ...unionOptions({ declared })]);
  }
  return { ...schema, response };
}
