import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { RoleId } from '../../domain/branded-ids/role-id';
import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type { IChurchAccessManager } from '../../domain/contracts/application/church-access-manager';
import type { IMinistryMembershipManager } from '../../domain/contracts/application/ministry-membership-manager';
import type { IPeopleListManager } from '../../domain/contracts/application/people-list-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';
import { registerActiveChurchPreValidation } from '../auth/active-church-pre-validation';
import { assertPermissionHeld, requireReach } from '../auth/permission-access';
import {
  changeMinistryAccessBodySchema,
  churchAccessChangeBodySchema,
  churchAccessChangeResponseSchema,
  endMinistryMembershipBodySchema,
  endMinistryMembershipResponseSchema,
  membershipOutcomeMapper,
  ministryMembershipChangeResponseSchema,
  ministryMembershipParamsSchema,
  peopleListQuerystringSchema,
  peopleListResponseSchema,
  personDetailMapper,
  personDetailResponseSchema,
  personParamsSchema,
  setMinistryRolesBodySchema,
  upcomingAssignmentsResponseSchema,
} from '../dtos/people-list.dto';
import { requestCaller } from '../utils/request-caller';
import type { PeopleControllerDependencies } from './people-controller.types';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  authErrorResponses,
  errorResponseSchema,
} from '@/shared/api/dtos/error-response.dto';
import { withPageLimit } from '@/shared/api/dtos/page-limit.dto';
import { RefusalError } from '@/shared/api/utils/refusal-error';

/** The People directory: the Active Church's members within the caller's authority. */
export class PeopleController implements FastifyController {
  readonly prefix = '/people';

  private readonly peopleListManager: IPeopleListManager;
  private readonly churchAccessManager: IChurchAccessManager;
  private readonly ministryMembershipManager: IMinistryMembershipManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard;
  private readonly maxPageSize: number;

  constructor({
    peopleListManager,
    churchAccessManager,
    ministryMembershipManager,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
    config,
  }: PeopleControllerDependencies) {
    this.peopleListManager = peopleListManager;
    this.churchAccessManager = churchAccessManager;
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
    const mayGrantRoles = (request: FastifyRequest) =>
      assertPermissionHeld({
        authorityGuard: this.authorityGuard,
        request,
        permission: 'core:access-roles.change',
      });

    app.patch(
      '/:memberId/church-access',
      {
        schema: {
          tags: ['people'],
          operationId: 'changeChurchAccess',
          summary: "Change a member's Church access",
          description:
            'Make a Church Member an admin of the Active Church, or remove their admin access, keeping at least one admin. Nobody may change the access of the Church Owner. Only a ChurchAdmin may call it; requesting the current level changes nothing. Church Membership, Ministry Memberships and Roles stay as they are.',
          params: personParamsSchema,
          body: churchAccessChangeBodySchema,
          response: {
            200: churchAccessChangeResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
            409: errorResponseSchema,
          },
        },
        // A non-admin is refused before any target lookup; the manager rechecks under the Church lock.
        preHandler: mayGrantRoles,
      },
      async (request, reply) => {
        const caller = requestCaller({ request });
        const { churchId, userId: actorId } = caller;
        const { memberId } = request.params;
        const { accessLevel } = request.body;
        const outcome = await this.churchAccessManager.changeChurchAccess({
          churchId,
          actorId,
          memberId,
          accessLevel,
        });
        if (outcome.kind === 'church-owner') {
          throw new RefusalError({ code: 'CHURCH_OWNER_ROLE_FIXED' });
        }
        if (outcome.kind === 'last-admin') {
          throw new RefusalError({ code: 'LAST_CHURCH_ADMIN' });
        }
        return reply.send(membershipOutcomeMapper.toResponse(outcome));
      },
    );

    app.put(
      '/:memberId/ministry-memberships/:membershipId/roles',
      {
        schema: {
          tags: ['people'],
          operationId: 'setMinistryRoles',
          summary: "Set a Ministry member's Roles",
          description:
            'Replace the complete Role set of one active Ministry Membership; omitted Roles are removed. A ChurchAdmin edits any membership; a Ministry leader edits volunteer-level members of a Ministry they lead and their own. Only active Roles of that Ministry may be added; held archived Roles may be kept or removed. A volunteer-level membership keeps at least one Role. Removing a Role an upcoming Assignment depends on is refused with every such Assignment. The same set changes nothing.',
          params: ministryMembershipParamsSchema,
          body: setMinistryRolesBodySchema,
          response: {
            200: ministryMembershipChangeResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
            409: z.union([
              upcomingAssignmentsResponseSchema,
              errorResponseSchema,
            ]),
            422: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const caller = requestCaller({ request });
        const { churchId, userId: actorId } = caller;
        // The area gate; the manager decides the target under the Church lock.
        await assertPermissionHeld({
          permission: 'core:ministry-members.change',
          authorityGuard: this.authorityGuard,
          request,
        });
        const { memberId, membershipId } = request.params;
        const { roleIds } = request.body;
        const outcome = await this.ministryMembershipManager.setMinistryRoles({
          churchId,
          actorId,
          memberId,
          membershipId,
          roleIds: roleIds.map(RoleId.from),
        });
        return reply.send(membershipOutcomeMapper.toResponse(outcome));
      },
    );

    app.patch(
      '/:memberId/ministry-memberships/:membershipId/access',
      {
        schema: {
          tags: ['people'],
          operationId: 'changeMinistryAccess',
          summary: "Change a member's Ministry Access Level",
          description:
            'Make a member a leader or a volunteer of one Ministry. Only a ChurchAdmin may call it. Promotion keeps Roles; a demotion needs at least one active Role, supplied as the complete roleIds set when the member holds none. Removing a Role an upcoming Assignment depends on refuses the whole operation with every such Assignment. The level and Roles save together under one audit; the current state changes nothing. Church access and other memberships stay as they are.',
          params: ministryMembershipParamsSchema,
          body: changeMinistryAccessBodySchema,
          response: {
            200: ministryMembershipChangeResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
            409: z.union([
              upcomingAssignmentsResponseSchema,
              errorResponseSchema,
            ]),
            422: errorResponseSchema,
          },
        },
        // A non-admin is refused before any target lookup; the manager rechecks under the Church lock.
        preHandler: mayGrantRoles,
      },
      async (request, reply) => {
        const caller = requestCaller({ request });
        const { churchId, userId: actorId } = caller;
        const { memberId, membershipId } = request.params;
        const { accessLevel, roleIds } = request.body;
        const outcome =
          await this.ministryMembershipManager.changeMinistryAccess({
            churchId,
            actorId,
            memberId,
            membershipId,
            accessLevel,
            roleIds: roleIds?.map(RoleId.from),
          });
        return reply.send(membershipOutcomeMapper.toResponse(outcome));
      },
    );

    app.delete(
      '/:memberId/ministry-memberships/:membershipId',
      {
        schema: {
          tags: ['people'],
          operationId: 'endMinistryMembership',
          summary: 'Remove a member from a Ministry',
          description:
            'End one active Ministry Membership: it becomes inactive with leftAt, keeping its Roles, past Assignments and answers as history, and its actionable AvailabilityChecks are withdrawn. A ChurchAdmin removes anyone; a Ministry leader removes volunteer-level members of a Ministry they lead, never a leader or themselves. Refused while an upcoming Assignment depends on the membership, with every such Assignment. Church Membership, the Volunteer profile and other Ministries are unchanged; rejoining is a new add to the Ministry. The person is told by bell and email, with the optional message (trimmed, at most 500 characters, blank means none), unless they removed themselves.',
          params: ministryMembershipParamsSchema,
          body: endMinistryMembershipBodySchema,
          response: {
            200: endMinistryMembershipResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
            409: z.union([
              upcomingAssignmentsResponseSchema,
              errorResponseSchema,
            ]),
          },
        },
      },
      async (request, reply) => {
        const caller = requestCaller({ request });
        const { churchId, userId: actorId } = caller;
        // The area gate; the manager decides the target under the Church lock.
        await assertPermissionHeld({
          permission: 'core:ministry-members.change',
          authorityGuard: this.authorityGuard,
          request,
        });
        const { memberId, membershipId } = request.params;
        const outcome =
          await this.ministryMembershipManager.endMinistryMembership({
            churchId,
            actorId,
            memberId,
            membershipId,
            message: request.body?.message || undefined,
          });
        return reply.send(membershipOutcomeMapper.toResponse(outcome));
      },
    );

    app.get(
      '/:memberId',
      {
        schema: {
          tags: ['people'],
          operationId: 'getPerson',
          summary: 'Get a person',
          description:
            'One Church Member of the Active Church with their active Ministry cards. A ChurchAdmin sees every card and the Church access facts; a Ministry leader sees only cards of Ministries they lead and no Church access. A missing, other-Church or out-of-scope member id is one 404.',
          params: personParamsSchema,
          response: {
            200: personDetailResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const caller = requestCaller({ request });
        const { churchId, userId: callerId, actor: callerActor } = caller;
        const scope = await requireReach({
          permission: 'core:people.view',
          authorityGuard: this.authorityGuard,
          request,
        });
        const result = await this.peopleListManager.get({
          churchId,
          scope,
          callerId,
          callerActor,
          memberId: request.params.memberId,
        });
        if (!result) throw new RefusalError({ code: 'NOT_FOUND' });
        return reply.send(personDetailMapper.toResponse(result));
      },
    );

    app.get(
      '/',
      {
        schema: {
          tags: ['people'],
          operationId: 'listPeople',
          summary: 'List people',
          description:
            "List the Active Church's members ordered by name. A ChurchAdmin sees every member, including those in no Ministry; a Ministry leader sees only members of Ministries they lead, with only those Ministries shown. Search (trimmed, case-insensitive literal name/email substring), Ministry and Access filters combine before pagination. `ministryId` takes either one Ministry id from `options.ministries` (any other Ministry is refused as not found) or the reserved value `none`, which keeps exactly the members `counts.withoutMinistry` counts: those with no active membership in a visible Ministry, so with a leader/volunteer `access` it matches nobody and for a leader it is always empty. Unknown query keys, including the removed `withoutMinistry` flag, are refused as validation errors. `counts` covers the caller's whole scope: it ignores the filters and the cursor, so every page repeats the same values. `leaders`/`volunteers` count members with an active membership at that level in a visible Ministry (one person can be both); `withoutMinistry` counts members with none, so it is always 0 for a leader.",
          querystring: withPageLimit({
            querystring: peopleListQuerystringSchema,
            maxPageSize: this.maxPageSize,
          }),
          response: {
            200: peopleListResponseSchema,
            ...authErrorResponses,
          },
        },
      },
      async (request, reply) => {
        const caller = requestCaller({ request });
        const { churchId } = caller;
        const scope = await requireReach({
          permission: 'core:people.view',
          authorityGuard: this.authorityGuard,
          request,
        });
        const { cursor, limit, ...filters } = request.query;
        return reply.send(
          await this.peopleListManager.list({
            churchId,
            scope,
            filters,
            cursor,
            limit,
          }),
        );
      },
    );
  }
}
