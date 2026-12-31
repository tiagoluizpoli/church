import type { FastifySchema } from 'fastify';
import type { z } from 'zod';

/** A refusal body sent before a handler runs: its codes, a message, maybe issues. */
export type RefusalSchema = z.ZodObject<{
  error: z.ZodEnum;
  message: z.ZodString;
}>;

/** Status → the refusal a hook or the validator sends with it. */
export type RefusalResponses = Record<number, RefusalSchema>;

export interface DeclareRefusalsInput {
  /** The route's schema; a route without one serializes nothing and is left alone. */
  schema: FastifySchema | undefined;
  refusals: RefusalResponses;
}

export interface UnionOptionsInput {
  declared: z.ZodType;
}

export interface RefusalBodiesInput {
  refusal: RefusalSchema;
}

export interface DeclaresRefusalInput
  extends UnionOptionsInput,
    RefusalBodiesInput {}

export interface EncodedInput {
  declared: z.ZodType;
  body: unknown;
}
