import { z } from 'zod';
import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';
import { registerActiveChurchPreValidation } from '../auth/active-church-pre-validation';
import { idSchema } from '../dtos/id.dto';
import { requestCaller } from '../utils/request-caller';
import type { CallerCapabilitiesControllerDependencies } from './caller-capabilities-controller.types';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { authErrorResponses } from '@/shared/api/dtos/error-response.dto';

const callerCapabilitiesResponseSchema = z.object({
  churchId: idSchema,
  isChurchAdmin: z.boolean(),
  ledMinistries: z.array(z.object({ ministryId: idSchema, name: z.string() })),
  hasVolunteerMembership: z.boolean(),
});

export class CallerCapabilitiesController implements FastifyController {
  readonly prefix = '';

  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard;

  constructor({
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
  }: CallerCapabilitiesControllerDependencies) {
    this.activeChurchResolver = activeChurchResolver;
    this.sessionGateway = sessionGateway;
    this.authorityGuard = authorityGuard;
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
            'Return the current caller capacities in the Active Church. This is navigation data, not an authorization grant.',
          response: {
            200: callerCapabilitiesResponseSchema,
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
