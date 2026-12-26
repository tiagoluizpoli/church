import type { FastifyReply, FastifyRequest } from 'fastify';
import type { ErrorMessage, RefusalCode } from './error-table.types';

export interface RefuseInput {
  reply: FastifyReply;
  request: FastifyRequest;
  code: RefusalCode;
  /** Replaces the table's sentence for the code. */
  sentence?: ErrorMessage;
}
