import { z } from 'zod';
import { UndoKey } from '../../domain/branded-ids/undo-key';
import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type { IMinistryMembersListManager } from '../../domain/contracts/application/ministry-members-list-manager';
import type { IMinistryMembershipManager } from '../../domain/contracts/application/ministry-membership-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';
import { registerActiveChurchPreValidation } from '../auth/active-church-pre-validation';
import {
  assertMinistryPermission,
  assertPermissionHeld,
} from '../auth/permission-access';
import { ministryParamsSchema } from '../dtos/id.dto';
import {
  addMinistryMemberBodySchema,
  addMinistryMemberResponseSchema,
  ministryCandidatesQuerystringSchema,
  ministryCandidatesResponseSchema,
  ministryMembershipParamsSchema,
  ministryMembersQuerystringSchema,
  ministryMembersResponseSchema,
  ministrySummaryResponseSchema,
  undoMinistryMemberAddBodySchema,
} from '../dtos/ministry-members.dto';
import { membershipOutcomeMapper } from '../dtos/people-list.dto';
import { requestCaller } from '../utils/request-caller';
import type { MinistryMembersControllerDependencies } from './ministry-members-controller.types';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  authErrorResponses,
  errorResponseSchema,
} from '@/shared/api/dtos/error-response.dto';
import { withPageLimit } from '@/shared/api/dtos/page-limit.dto';
import { RefusalError } from '@/shared/api/utils/refusal-error';

/** A Ministry's Membros tab, for ChurchAdmins and the Ministry's own leaders: the list, who could be added, and the add. */
export class MinistryMembersController implements FastifyController {
  readonly prefix = '/ministries';

  private readonly ministryMembersListManager: IMinistryMembersListManager;
  private readonly ministryMembershipManager: IMinistryMembershipManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard;
  private readonly maxPageSize: number;

  constructor({
    ministryMembersListManager,
    ministryMembershipManager,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
    config,
  }: MinistryMembersControllerDependencies) {
    this.ministryMembersListManager = ministryMembersListManager;
    this.ministryMembershipManager = ministryMembershipManager;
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
      '/:ministryId/summary',
      {
        schema: {
          tags: ['ministries'],
          operationId: 'getMinistrySummary',
          params: ministryParamsSchema,
          summary: 'Count what a Ministry holds',
          description:
            "The Ministry workspace header: its active leaders and volunteers (as the members list counts them), its active Sectors and Roles, and the active Roles no active member holds. A ChurchAdmin reads any Ministry, a Ministry leader the ones they lead; a caller who manages no Ministry is 403, and a Ministry outside the caller's reach, archived or unknown is 404.",
          response: {
            200: ministrySummaryResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { ministryId } = request.params;
        await assertMinistryPermission({
          permission: 'core:ministries.view',
          authorityGuard: this.authorityGuard,
          request,
          ministryId,
        });
        const { churchId } = requestCaller({ request });
        const counts = await this.ministryMembersListManager.summarize({
          churchId,
          ministryId,
        });
        if (!counts) throw new RefusalError({ code: 'NOT_FOUND' });
        return reply.send(counts);
      },
    );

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
        await assertMinistryPermission({
          permission: 'core:ministry-members.view',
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

    app.get(
      '/:ministryId/members/candidates',
      {
        schema: {
          tags: ['ministries'],
          operationId: 'listMinistryAddCandidates',
          params: ministryParamsSchema,
          summary: 'List who could be added to a Ministry',
          description:
            "The Church Members with no active Ministry Membership in a managed Ministry, each with the Church Membership id, name, email, whether it is the caller and whether they volunteer in another Church (that Church is never returned). People with only a pending invitation are not Church Members and never listed. Ordered by name then Church Membership id; search is a trimmed, case-insensitive literal name/email substring. `hasCandidates` ignores the search and the cursor. A ChurchAdmin reads any Ministry, a Ministry leader the ones they lead; a caller who manages no Ministry is 403, and a Ministry outside the caller's reach, archived or unknown is 404.",
          querystring: withPageLimit({
            querystring: ministryCandidatesQuerystringSchema,
            maxPageSize: this.maxPageSize,
          }),
          response: {
            200: ministryCandidatesResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { ministryId } = request.params;
        await assertMinistryPermission({
          permission: 'core:ministry-members.view',
          authorityGuard: this.authorityGuard,
          request,
          ministryId,
        });
        const { churchId, userId: callerId } = requestCaller({ request });
        const { search, cursor, limit } = request.query;
        const page = await this.ministryMembersListManager.listCandidates({
          churchId,
          ministryId,
          callerId,
          search,
          cursor,
          limit,
        });
        if (!page) throw new RefusalError({ code: 'NOT_FOUND' });
        return reply.send(page);
      },
    );

    app.post(
      '/:ministryId/members',
      {
        schema: {
          tags: ['ministries'],
          operationId: 'addMinistryMember',
          params: ministryParamsSchema,
          body: addMinistryMemberBodySchema,
          summary: 'Add a Church Member to a Ministry',
          description:
            "Adds a Church Member to the Ministry at once, with no invitation (ADR-0019), creating their Volunteer profile when they have none, and answers the fresh membership. A ChurchAdmin adds anyone, themselves included, at either level; a Ministry leader adds to a Ministry they lead at `volunteer` level only (403 at `leader`). At `volunteer` level at least one Role is required (422); only active Roles of this Ministry may be granted. An ended membership is never reopened: rejoining is a fresh membership. Someone already in the Ministry is 409 `ALREADY_MINISTRY_MEMBER`; someone who volunteers in another Church is 409 `VOLUNTEERS_IN_ANOTHER_CHURCH`, without naming it. An unknown Church Member, or a Ministry outside the caller's reach, archived or unknown, is 404. Every add, a self-add included, answers an `undoWindow` within which its actor may undo it (Desfazer). Someone else added is told by a bell and email Notification once that window ends without an undo, and `notificationPending` says so; adding yourself tells nobody.",
          response: {
            201: addMinistryMemberResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
            409: errorResponseSchema,
            422: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        // The function gate (403); the manager decides the Ministry and level under the Church lock.
        await assertPermissionHeld({
          permission: 'core:ministry-members.change',
          authorityGuard: this.authorityGuard,
          request,
        });
        const { churchId, userId: actorId } = requestCaller({ request });
        const { memberId, ministryAccessLevel, roleIds } = request.body;
        const outcome = await this.ministryMembershipManager.addToMinistry({
          churchId,
          actorId,
          memberId,
          ministryId: request.params.ministryId,
          accessLevel: ministryAccessLevel,
          roleIds,
        });
        return reply
          .code(201)
          .send(membershipOutcomeMapper.toResponse(outcome));
      },
    );

    app.post(
      '/:ministryId/members/:membershipId/undo',
      {
        schema: {
          tags: ['ministries'],
          operationId: 'undoMinistryMemberAdd',
          params: ministryMembershipParamsSchema,
          body: undoMinistryMemberAddBodySchema,
          summary: 'Undo the caller’s add of a Church Member to a Ministry',
          description:
            'Within the undo window the add answered (Desfazer), puts the person back where they were: deletes the membership and its Roles, and the Volunteer profile when the add created it and it holds no other membership, and cancels any held Notification, so the person is never told. A self-add is undone the same way. The identity audit keeps both the add and the undo. Only the person who made the add (403 for anyone else who manages the Ministry). 409 `UNDO_WINDOW_CLOSED` once the window has ended, for another window’s key or an ended membership; afterwards the way back is the normal remove. 409 `UPCOMING_ASSIGNMENTS` while an upcoming Assignment already needs the membership. An unknown or already undone membership, or one outside the caller’s reach, is 404. A refusal changes nothing.',
          response: {
            204: z.null(),
            ...authErrorResponses,
            404: errorResponseSchema,
            409: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        await assertPermissionHeld({
          permission: 'core:ministry-members.change',
          authorityGuard: this.authorityGuard,
          request,
        });
        const { churchId, userId: actorId } = requestCaller({ request });
        const { ministryId, membershipId } = request.params;
        const outcome = await this.ministryMembershipManager.undoAdd({
          churchId,
          actorId,
          ministryId,
          membershipId,
          undoKey: UndoKey.from(request.body.undoKey),
        });
        membershipOutcomeMapper.toResponse(outcome);
        return reply.status(204).send(null);
      },
    );
  }
}
