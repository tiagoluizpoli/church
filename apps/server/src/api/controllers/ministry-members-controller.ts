import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type { IMinistryMembersListManager } from '../../domain/contracts/application/ministry-members-list-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure';
import type { FastifyTypedInstance } from '../../main/fastify/types';
import { registerActiveChurchPreValidation } from '../auth/active-church-pre-validation';
import { assertMinistryManagement } from '../auth/authority-access';
import type { FastifyController } from '../contracts/fastify-controller';
import {
  authErrorResponses,
  errorResponseSchema,
} from '../dtos/error-response.dto';
import { ministryParamsSchema } from '../dtos/id.dto';
import {
  ministryMembersQuerystringSchema,
  ministryMembersResponseSchema,
} from '../dtos/ministry-members.dto';
import { withPageLimit } from '../dtos/page-limit.dto';
import { RefusalError } from '../utils/refusal-error';
import { requestCaller } from '../utils/request-caller';
import type { MinistryMembersControllerDependencies } from './ministry-members-controller.types';

/** A Ministry's Membros tab, for ChurchAdmins and the Ministry's own leaders. */
export class MinistryMembersController implements FastifyController {
  readonly prefix = '/ministries';

  private readonly ministryMembersListManager: IMinistryMembersListManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard;
  private readonly maxPageSize: number;

  constructor({
    ministryMembersListManager,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
    config,
  }: MinistryMembersControllerDependencies) {
    this.ministryMembersListManager = ministryMembersListManager;
    this.activeChurchResolver = activeChurchResolver;
    this.sessionGateway = sessionGateway;
    this.authorityGuard = authorityGuard;
    this.maxPageSize = config.people.maxPageSize;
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
      '/:ministryId/members',
      {
        schema: {
          tags: ['ministries'],
          operationId: 'listMinistryMembers',
          params: ministryParamsSchema,
          summary: "List a Ministry's members",
          description:
            "The active Ministry Memberships of a managed Ministry, each with the person's Church Membership id, name, email, whether it is the caller, the Ministry Access Level and the Roles held there (archived ones flagged, ordered by name then id). Ordered by name then Church Membership id. Search (trimmed, case-insensitive literal name/email substring), `level` and `roleId` (holds that Role) combine before pagination. `counts` covers the whole Ministry: it ignores the filters and the cursor. A ChurchAdmin reads any Ministry, a Ministry leader the ones they lead; a caller who manages no Ministry is 403, and a Ministry outside the caller's reach, archived or unknown is 404.",
          querystring: withPageLimit({
            querystring: ministryMembersQuerystringSchema,
            maxPageSize: this.maxPageSize,
          }),
          response: {
            200: ministryMembersResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { ministryId } = request.params;
        await assertMinistryManagement({
          authorityGuard: this.authorityGuard,
          request,
          ministryId,
        });
        const { churchId, userId: callerId } = requestCaller({ request });
        const { cursor, limit, ...filters } = request.query;
        const page = await this.ministryMembersListManager.list({
          churchId,
          ministryId,
          callerId,
          filters,
          cursor,
          limit,
        });
        if (!page) throw new RefusalError({ code: 'NOT_FOUND' });
        return reply.send(page);
      },
    );
  }
}
