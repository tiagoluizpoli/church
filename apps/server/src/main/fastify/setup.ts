import { allowedOrigins, DESKTOP_ORIGIN } from '@church/auth/allowed-origins';
import { env } from '@church/env/server';
import { m } from '@church/i18n/messages';
import fastifyCors from '@fastify/cors';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { DomainError } from '@lunalabs/building-blocks';
import apiReference from '@scalar/fastify-api-reference';
import Fastify from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import pino from 'pino';
import PinoPretty from 'pino-pretty';
import { auth } from '../di/server-auth';
import { fastifyOtel } from '../instrumentation';
import { domainErrorMessage, errorStatus } from './error-catalog';
import { requestId } from './request-id';
import type {
  CreateFastifyInput,
  FastifyFactory,
  LoggingOptionsInput,
  ReportUnexpectedInput,
  SendServiceUnavailableInput,
  SignedOutMeanwhileInput,
} from './setup.types';
import { registerE2eTargetHeader } from '@/modules/core/api/utils/e2e-target-header';
import {
  archiveBlockers,
  archiveRemovable,
  conflictingCycles,
  existingInvitation,
  invalidEvents,
  outsideEvents,
  templateCollisions,
  validationField,
  validationReason,
} from '@/modules/core/api/utils/error-messages';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import {
  redactUrl,
  serializeError,
  serializeRequest,
} from '@/modules/core/infrastructure/privacy/privacy';
import { AuthBackendUnavailableError } from '@/modules/core/infrastructure/services/auth-backend-unavailable-error';
import {
  flaggedBlocks,
  headcountFloors,
  publishedShiftIds,
  remindAvailableAt,
  shiftResponses,
  upcomingAssignments,
} from '@/modules/scheduling/api/utils/scheduling-error-messages';
import { HardConstraintError } from '@/modules/scheduling/domain/conflict/errors/hard-constraint-error';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  originErrorResponses,
  requestValidationErrorResponses,
} from '@/shared/api/dtos/error-response.dto';
import { connectionErrorCode } from '@/shared/api/utils/connection-error';
import { debugEndpointsEnabled } from '@/shared/api/utils/debug-endpoints';
import { declareRefusals } from '@/shared/api/utils/declare-refusals';
import { headersFromRequest } from '@/shared/api/utils/headers';
import { RefusalError } from '@/shared/api/utils/refusal-error';
import { refuse } from '@/shared/api/utils/refuse';
import { requestLocale } from '@/shared/api/utils/request-locale';

// moduleResolution:bundler cannot expose call signatures for CJS export= packages.
// Cast to a concrete factory type so TypeScript knows the return value is a FastifyInstance.
const createFastifyInstance = Fastify as unknown as FastifyFactory;

const logSerializers = { req: serializeRequest, err: serializeError };

export { DESKTOP_ORIGIN };

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Unexpected 500s only; expected outcomes and 503s are never reported. */
function reportUnexpected({
  errorReporter,
  error,
  request,
}: ReportUnexpectedInput): void {
  const { id, userId, churchId, method, url, headers } = request;
  errorReporter.report({
    error,
    traceId: id,
    userId,
    churchId,
    request: { method, url, headers },
  });
}

/** A transient outage (auth backend or database): retry shortly, nothing to report. */
function sendServiceUnavailable({
  reply,
  message,
}: SendServiceUnavailableInput) {
  return reply.status(503).header('Retry-After', '5').send({
    error: 'SERVICE_UNAVAILABLE',
    message,
  });
}

/** Fastify's logger options for the mode; a given stream wins in any mode. */
function loggingOptions({ logStream, isTest, isProd }: LoggingOptionsInput) {
  const loggerOptions = { level: env.LOG_LEVEL, serializers: logSerializers };
  if (logStream) return { loggerInstance: pino(loggerOptions, logStream) };
  // Errors only, unredacted with their cause chain (test data is synthetic),
  // so a test's unexpected 500 names its cause instead of a bare requestId.
  if (isTest) {
    const testOptions = {
      level: 'error',
      serializers: { ...logSerializers, err: pino.stdSerializers.errWithCause },
    };
    return { loggerInstance: pino(testOptions, process.stderr) };
  }
  if (isProd) return { logger: loggerOptions };
  // Bun doesn't support pino worker-thread transports — use a synchronous
  // pino-pretty stream in dev instead of the transport API.
  const prettyStream = PinoPretty({
    colorize: true,
    translateTime: 'HH:MM:ss',
  });
  return { loggerInstance: pino(loggerOptions, prettyStream) };
}

export async function createFastify({
  locale: localeSettings,
  errorReporter,
  logStream,
  sessionGateway,
}: CreateFastifyInput): Promise<FastifyTypedInstance> {
  const isTest = env.NODE_ENV === 'test';
  const isProd = env.NODE_ENV === 'production';

  const logging = loggingOptions({ logStream, isTest, isProd });
  const app = createFastifyInstance({
    genReqId: requestId,
    trustProxy: env.TRUST_PROXY_HOPS,
    ...logging,
  }).withTypeProvider<ZodTypeProvider>();

  // First, so its onRequest hook runs right after genReqId (see request-id.ts).
  await app.register(fastifyOtel.plugin());

  registerE2eTargetHeader({ app, enabled: debugEndpointsEnabled() });

  await app.register(fastifyCors, {
    origin: [...allowedOrigins],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'traceparent',
    ],
    // `date` lets the web count server deadlines on a device with a wrong clock.
    exposedHeaders: ['x-request-id', 'date'],
    credentials: true,
    maxAge: 86400,
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // The validator refuses a route's params, query, body or headers with 422
  // before its handler runs: every validated route declares that refusal. A
  // route with `attachValidation` answers its own 422 instead.
  app.addHook('onRoute', (routeOptions) => {
    const { schema } = routeOptions;
    const validated =
      schema?.params ?? schema?.querystring ?? schema?.body ?? schema?.headers;
    if (validated === undefined || routeOptions.attachValidation) return;
    routeOptions.schema = declareRefusals({
      schema,
      refusals: requestValidationErrorResponses,
    });
  });

  app.decorateRequest('userId', UserId.from(''));
  app.decorateRequest('volunteerId', VolunteerId.from(''));
  app.decorateRequest('churchId', ChurchId.from(''));
  app.decorateRequest('locale', localeSettings.defaultLocale);
  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id);
    request.locale = requestLocale({
      cookieHeader: request.headers.cookie,
      ...localeSettings,
    });
  });

  // Non-browser clients send neither header and pass. A browser sends Origin
  // on every non-GET; an allowed one may be cross-site (CORS), any other
  // Origin, or a cross-site request without one, is refused. After the
  // locale hook, so the refusal reads in the request locale.
  app.addHook('onRequest', async (request) => {
    if (SAFE_METHODS.has(request.method)) return;
    const { origin, 'sec-fetch-site': fetchSite } = request.headers;
    const allowed = origin !== undefined && allowedOrigins.includes(origin);
    if (allowed || (origin === undefined && fetchSite !== 'cross-site')) return;
    throw new RefusalError({ code: 'FORBIDDEN' });
  });

  // A non-GET route without a 403 is public: the Origin check is its only
  // 403. A guarded route already declares the session's `{ error, message }`.
  app.addHook('onRoute', (routeOptions) => {
    const methods = [routeOptions.method].flat();
    if (methods.every((method) => SAFE_METHODS.has(method))) return;
    const response = routeOptions.schema?.response as
      | Record<string, unknown>
      | undefined;
    if (response?.[403] !== undefined) return;
    routeOptions.schema = declareRefusals({
      schema: routeOptions.schema,
      refusals: originErrorResponses,
    });
  });

  await app.register(swagger, {
    openapi: {
      info: { title: 'Church API', version: '1.0.0' },
      tags: [
        { name: 'events', description: 'Event management endpoints' },
        {
          name: 'event-time-blocks',
          description: 'Event EventTimeBlock endpoints',
        },
        { name: 'assignments', description: 'Assignment endpoints' },
        {
          name: 'ministries',
          description: 'Ministry and invitation endpoints',
        },
        {
          name: 'planning',
          description: 'Church-administration planning endpoints',
        },
        {
          name: 'prepare',
          description: 'MinistryParticipation prepare endpoints',
        },
        {
          name: 'assign',
          description: 'Cycle and shift assign endpoints',
        },
        {
          name: 'caller-capabilities',
          description: 'Current caller capabilities in the Active Church',
        },
        { name: 'volunteer', description: 'Volunteer-facing endpoints' },
        {
          name: 'active-church',
          description: 'Active Church selection endpoints',
        },
        {
          name: 'redemption',
          description: 'Church and Ministry Invitation redemption endpoints',
        },
        {
          name: 'redemption-debug',
          description:
            'Non-production debug endpoints for invitation redemption',
        },
      ],
    },
    transform: jsonSchemaTransform,
  });

  if (!isProd && !isTest) {
    await app.register(swaggerUi, {
      routePrefix: '/docs/swagger',
    });

    await app.register(apiReference, {
      routePrefix: '/docs/scalar',
      configuration: {
        theme: 'kepler',
        darkMode: true,
        hideDarkModeToggle: true,
        defaultOpenAllTags: true,
      },
    });
  }

  app.setErrorHandler(async (error, request, reply) => {
    const { locale } = request;
    const url = redactUrl({ url: request.url });
    const genericError = m.common_generic_error({}, { locale });
    if (await signedOutMeanwhile({ sessionGateway, error, request })) {
      request.log.warn(
        { err: error, url },
        'Session gone while the request ran: answering 401',
      );
      return refuse({ reply, request, code: 'UNAUTHORIZED' });
    }
    if (error instanceof RefusalError) {
      const { code, sentence } = error;
      return refuse({ reply, request, code, sentence });
    }
    if (error instanceof DomainError) {
      const status = errorStatus({ code: error.code }) ?? 500;
      request.log.warn(
        { code: error.code, message: error.message },
        'DomainError',
      );
      const message = domainErrorMessage({ error, locale });
      if (message === undefined) {
        request.log.warn({ code: error.code }, 'No catalog message for code');
      }
      const reason =
        error instanceof HardConstraintError &&
        (error.reason === 'NOT_QUALIFIED' ||
          error.reason === 'DUPLICATE_ASSIGNMENT')
          ? error.reason
          : validationReason(error);
      const field = validationField(error);
      const blockers = archiveBlockers(error);
      const removable = archiveRemovable(error);
      const existing = existingInvitation(error);
      const assignments = upcomingAssignments(error);
      const cycles = conflictingCycles(error);
      const outside = outsideEvents(error);
      const invalid = invalidEvents(error);
      const collisions = templateCollisions(error);
      const floors = headcountFloors(error);
      const responses = shiftResponses(error);
      const flagged = flaggedBlocks(error);
      const published = publishedShiftIds(error);
      const availableAt = remindAvailableAt(error);
      return reply.status(status).send({
        error: error.code,
        message: message ?? genericError,
        ...(reason && { reason }),
        ...(field && { field }),
        ...(blockers && { blockers }),
        ...(removable && { removable }),
        ...(existing && { existingInvitation: existing }),
        ...(assignments && { assignments }),
        ...(cycles && { conflictingCycles: cycles }),
        ...(outside && { outsideEvents: outside }),
        ...(invalid && { invalidEvents: invalid }),
        ...(collisions && { collisions }),
        ...(floors && { headcountFloors: floors }),
        ...(responses && { shiftResponses: responses }),
        ...(flagged && { flaggedBlocks: flagged }),
        ...(published && { shiftIds: published }),
        ...(availableAt && { remindAvailableAt: availableAt }),
      });
    }

    if (hasZodFastifySchemaValidationErrors(error)) {
      return reply.code(422).send({
        error: 'VALIDATION_ERROR',
        message: m.common_validation_error({}, { locale }),
        issues: error.validation,
      });
    }

    // Fastify's own client errors (415 media type, 413 body size, 400 bad JSON)
    // are the caller's fault: answer their status, never report them as a crash.
    if (
      error instanceof Error &&
      'statusCode' in error &&
      typeof error.statusCode === 'number' &&
      error.statusCode >= 400 &&
      error.statusCode < 500
    ) {
      const { statusCode } = error;
      const code = 'code' in error ? error.code : undefined;
      request.log.warn({ code, statusCode, url }, 'Client error');
      return reply.status(statusCode).send({
        error: 'CLIENT_ERROR',
        message: genericError,
      });
    }

    if (isResponseSerializationError(error)) {
      request.log.error(
        { issues: error.cause.issues, url },
        'Serialization error',
      );
      reportUnexpected({ errorReporter, error, request });
      return reply.code(500).send({
        error: 'INTERNAL_SERVER_ERROR',
        message: genericError,
        requestId: request.id,
      });
    }

    if (error instanceof AuthBackendUnavailableError) {
      // A transient auth outage is a 503, never a 401 the client reads as a sign-out.
      // The cause's code only, as for the database: its message may carry the connection string.
      const code = connectionErrorCode({ error }) ?? null;
      request.log.error({ code, url }, 'Auth backend failure');
      return sendServiceUnavailable({ reply, message: genericError });
    }

    const connectionCode = connectionErrorCode({ error });
    if (connectionCode) {
      // Log the code only: the error message may carry the connection string.
      request.log.error(
        { code: connectionCode, url },
        'Database connection failure',
      );
      return sendServiceUnavailable({ reply, message: genericError });
    }

    request.log.error({ err: error, url }, 'Unhandled error');
    reportUnexpected({ errorReporter, error, request });
    return reply.status(500).send({
      error: 'INTERNAL_SERVER_ERROR',
      message: genericError,
      requestId: request.id,
    });
  });

  app.addHook('onResponse', (request, reply, done) => {
    const url = redactUrl({ url: request.url });
    request.log.info({
      method: request.method,
      url,
      statusCode: reply.statusCode,
      durationMs: reply.elapsedTime,
    });
    done();
  });

  app.route({
    method: ['GET', 'POST'],
    url: '/api/auth/*',
    async handler(request, reply) {
      const url = new URL(request.url, `http://${request.headers.host}`);
      const headers = new Headers();
      for (const [key, value] of Object.entries(request.headers)) {
        if (value) headers.append(key, value.toString());
      }
      const req = new Request(url.toString(), {
        method: request.method,
        headers,
        body: request.body ? JSON.stringify(request.body) : undefined,
      });
      const response = await auth.handler(req);
      reply.status(response.status);
      response.headers.forEach((value, key) => {
        reply.header(key, value);
      });
      reply.send(response.body ? await response.text() : null);
    },
  });

  return app;
}

/**
 * Whether a signed-in request failed because its account was deleted while
 * it waited: its session is gone now. Unknown when the auth backend is the
 * failure or does not answer; the error is then answered as it is.
 */
async function signedOutMeanwhile({
  sessionGateway,
  error,
  request,
}: SignedOutMeanwhileInput): Promise<boolean> {
  if (!sessionGateway || !request.userId) return false;
  // An outage is no deleted account, and a lookup would only add to its load.
  if (error instanceof AuthBackendUnavailableError) return false;
  if (connectionErrorCode({ error })) return false;
  const session = await sessionGateway
    .lookup({ headers: headersFromRequest(request) })
    .catch(() => undefined);
  return session === null;
}
