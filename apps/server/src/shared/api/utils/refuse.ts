import type { FastifyReply } from 'fastify';
import { CORE_ERROR_TABLE } from './error-table';
import type { RefuseInput } from './refuse.types';

/**
 * Sends a refusal: `{ error, message }` in the request locale. Controllers
 * throw a `RefusalError` instead; the global error handler answers it here.
 */
export function refuse({ reply, request, code }: RefuseInput): FastifyReply {
  const { status, message: localized } = CORE_ERROR_TABLE[code];
  const message = localized({}, { locale: request.locale });
  return reply.status(status).send({ error: code, message });
}
