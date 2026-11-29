import { isDeepStrictEqual } from 'node:util';
import type { FastifySchema } from 'fastify';
import { z } from 'zod';
import { refusalResponseSchema } from '../dtos/error-response.dto';
import type {
  DeclareRefusalsInput,
  DeclaresRefusalInput,
  EncodedInput,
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

/** A code no refusal sends: a schema that admits it doesn't name its codes. */
const UNDECLARED_CODE = 'UNDECLARED_CODE';

/** The body as the schema serializes it, or undefined when the schema refuses it. */
function encoded({ declared, body }: EncodedInput): unknown {
  const result = declared.safeEncode(body);
  return result.success ? result.data : undefined;
}

/**
 * The declared schema already names every code of the refusal and sends its
 * body unchanged: no 500, no stripped `issues`, and the code in its enum.
 */
function declaresRefusal({ declared, refusal }: DeclaresRefusalInput): boolean {
  if (unionOptions({ declared }).includes(refusal)) return true;
  return refusalBodies({ refusal }).every(
    (body) =>
      isDeepStrictEqual(encoded({ declared, body }), body) &&
      encoded({ declared, body: { ...body, error: UNDECLARED_CODE } }) ===
        undefined,
  );
}

/**
 * The route's schema with each refusal a hook or the validator sends before
 * its handler runs. A status the route doesn't declare gets the refusal plus
 * `refusalResponseSchema`, so a refusal the route sends there undeclared still
 * goes out as sent. A declared status that doesn't name the refusal's code,
 * or would refuse or strip its body, becomes a union with the refusal tried
 * first; it admits only its own codes, so every other body still reaches the
 * route's own schema.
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
    const declared = response[status] ?? refusalResponseSchema;
    if (declaresRefusal({ declared, refusal })) continue;
    response[status] = z.union([refusal, ...unionOptions({ declared })]);
  }
  return { ...schema, response };
}
