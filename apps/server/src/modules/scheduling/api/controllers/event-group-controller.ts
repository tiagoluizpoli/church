import type { IEventGroupManager } from '../../domain/contracts/application/event-group-manager';
import type { SchedulingPermissionQuestion } from '../../domain/permissions/scheduling-access';
import {
  eventGroupsBodySchema,
  eventGroupsResponseSchema,
} from '../dtos/event-group.dto';
import type { EventGroupControllerDependencies } from './event-group-controller.types';
import { registerActiveChurchPreValidation } from '@/modules/core/api/auth/active-church-pre-validation';
import { assertMinistryPermission } from '@/modules/core/api/auth/permission-access';
import { ministryParamsSchema } from '@/modules/core/api/dtos/id.dto';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  authErrorResponses,
  errorResponseSchema,
} from '@/shared/api/dtos/error-response.dto';

/**
 * A Ministry's Event groups for its export (#1247), read and saved whole, for
 * the Ministry's leaders and ChurchAdmins.
 */
export class EventGroupController implements FastifyController {
  readonly prefix = '/ministries/:ministryId/event-groups';

  private readonly eventGroupManager: IEventGroupManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard<SchedulingPermissionQuestion>;

  constructor({
    eventGroupManager,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
  }: EventGroupControllerDependencies) {
    this.eventGroupManager = eventGroupManager;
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
    const authorityGuard = this.authorityGuard;
    const errors = { ...authErrorResponses, 404: errorResponseSchema };

    app.get(
      '/',
      {
        schema: {
          tags: ['ministries'],
          operationId: 'getEventGroups',
          params: ministryParamsSchema,
          summary: "Read a Ministry's Event groups",
          description:
            "The Ministry's Event groups in order with their EventTemplates, the catch-all's custom name, and every EventTemplate of the Church. No groups means the export is one plain list.",
          response: { 200: eventGroupsResponseSchema, ...errors },
        },
      },
      async (request, reply) => {
        const { ministryId } = request.params;
        await assertMinistryPermission({
          authorityGuard,
          request,
          permission: 'scheduling:usual-setup.view',
          ministryId,
        });
        return reply.send(
          await this.eventGroupManager.read({
            churchId: request.churchId,
            ministryId,
          }),
        );
      },
    );

    app.put(
      '/',
      {
        schema: {
          tags: ['ministries'],
          operationId: 'saveEventGroups',
          params: ministryParamsSchema,
          summary: "Save a Ministry's Event groups",
          description:
            'Replace the whole ordered list; an empty list returns to one plain list and the last save wins. Each EventTemplate sits in at most one group (422 otherwise); a template outside the Church is 404. 409 `MINISTRY_NOT_SERVING` once the Ministry stopped serving Volunteer Scheduling; a stopping one still saves.',
          body: eventGroupsBodySchema,
          response: {
            200: eventGroupsResponseSchema,
            ...errors,
            409: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { ministryId } = request.params;
        await assertMinistryPermission({
          authorityGuard,
          request,
          permission: 'scheduling:usual-setup.change',
          ministryId,
        });
        const { groups, catchAllName } = request.body;
        return reply.send(
          await this.eventGroupManager.save({
            churchId: request.churchId,
            ministryId,
            groups,
            catchAllName,
          }),
        );
      },
    );
  }
}
