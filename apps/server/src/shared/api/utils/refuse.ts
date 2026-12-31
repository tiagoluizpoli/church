import type { FastifyReply } from 'fastify';
import { CORE_ERROR_TABLE } from './error-table';
import type { RefuseInput } from './refuse.types';

/**
 * Sends a refusal: `{ error, message }` in the request locale. Controllers
 * throw a `RefusalError` instead; the global error handler answers it here.
 */
export function refuse({
  reply,
  request,
  code,
  sentence,
}: RefuseInput): FastifyReply {
  const { status, message: tableSentence } = CORE_ERROR_TABLE[code];
  const message = (sentence ?? tableSentence)({}, { locale: request.locale });
  return reply.status(status).send({ error: code, message });
}
