import type { Locale } from '@church/i18n/runtime';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { DestinationStream } from 'pino';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';
import type { ErrorReporter } from '@/shared/domain/contracts/infrastructure/error-reporter';

export type FastifyFactory = (
  opts?: Record<string, unknown>,
) => FastifyInstance;

export interface LocaleSettings {
  localeCookieName: string;
  defaultLocale: Locale;
}

export interface CreateFastifyInput {
  locale: LocaleSettings;
  /** The composition root's reporter, for unexpected 500s. */
  errorReporter: ErrorReporter;
  /** Forces logging to this stream in any mode; tests capture log lines here. */
  logStream?: DestinationStream;
  /**
   * Looks the session up again when a signed-in request fails, so a request
   * whose account was deleted while it ran answers 401 (spec #1545 section 5).
   */
  sessionGateway?: Pick<SessionGateway, 'lookup'>;
}

export interface SignedOutMeanwhileInput {
  sessionGateway: Pick<SessionGateway, 'lookup'> | undefined;
  error: unknown;
  request: FastifyRequest;
}

export interface ReportUnexpectedInput {
  errorReporter: ErrorReporter;
  error: unknown;
  request: FastifyRequest;
}

export interface SendServiceUnavailableInput {
  reply: FastifyReply;
  message: string;
}

export interface LoggingOptionsInput {
  logStream: DestinationStream | undefined;
  isTest: boolean;
  isProd: boolean;
}
