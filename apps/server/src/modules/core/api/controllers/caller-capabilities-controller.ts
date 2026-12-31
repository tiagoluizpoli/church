import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';
import { corePermissionCatalog } from '../../domain/permissions/core-permission-catalog';
import { registerActiveChurchPreValidation } from '../auth/active-church-pre-validation';
import {
  type CallerCapabilitiesSchema,
  callerCapabilitiesSchema,
} from '../dtos/caller-capabilities.dto';
import { requestCaller } from '../utils/request-caller';
import type { CallerCapabilitiesControllerDependencies } from './caller-capabilities-controller.types';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { authErrorResponses } from '@/shared/api/dtos/error-response.dto';

export class CallerCapabilitiesController implements FastifyController {
  readonly prefix = '';

  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard;
  private readonly responseSchema: CallerCapabilitiesSchema;

  constructor({
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
    // Core's names alone, as an authority manager built without the whole catalog.
    // It must list the manager's catalog, or a Scheduling or Billing holder gets a 500.
    responseSchema = callerCapabilitiesSchema({
      permissions: corePermissionCatalog.permissions,
    }),
  }: CallerCapabilitiesControllerDependencies) {
    this.activeChurchResolver = activeChurchResolver;
    this.sessionGateway = sessionGateway;
    this.authorityGuard = authorityGuard;
    this.responseSchema = responseSchema;
  }

  // named-parameters-ignore: Fastify plugin signature (instance, opts); registered through app.register
  registerRoutes(
    app: FastifyTypedInstance,
    _opts: Record<string, unknown>,
  ): void {
    registerActiveChurchPreValidation({
      app,
      resolver: this.activeChurchResolver,
      sessionGateway: this.sessionGateway,
    });

    app.get(
      '/caller-capabilities',
      {
        schema: {
          tags: ['caller-capabilities'],
          operationId: 'getCallerCapabilities',
          summary: 'Get caller capabilities for the Active Church',
          description:
            'Return the current caller capacities in the Active Church. This is navigation data, not an authorization grant. `memberId` is the Church Member id of the caller, null without a Church Membership.',
          response: {
            200: this.responseSchema,
            ...authErrorResponses,
          },
        },
      },
      async (request, reply) => {
        const capabilities =
          await this.authorityGuard.resolveCallerCapabilities(
            requestCaller({ request }),
          );
        return reply.send(capabilities);
      },
    );
  }
}
