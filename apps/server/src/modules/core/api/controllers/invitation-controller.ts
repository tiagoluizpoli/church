import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type { IInvitationListManager } from '../../domain/contracts/application/invitation-list-manager';
import type { IMinistryInvitationManager } from '../../domain/contracts/application/ministry-invitation-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';
import { registerActiveChurchPreValidation } from '../auth/active-church-pre-validation';
import { assertPermission, requireListAccess } from '../auth/permission-access';
import {
  adminInvitationMapper,
  adminInvitationResponseSchema,
  mintAdminInvitationBodySchema,
  mintAdminInvitationConflictSchema,
} from '../dtos/admin-invitation.dto';
import {
  churchInvitationResendMapper,
  churchInvitationResendResponseSchema,
} from '../dtos/church-invitation-resend.dto';
import {
  invitationDetailResponseSchema,
  invitationListMapper,
  invitationListQuerystringSchema,
  invitationListResponseSchema,
  invitationReadParamsSchema,
} from '../dtos/invitation-list.dto';
import { requestCaller } from '../utils/request-caller';
import type { InvitationControllerDependencies } from './invitation-controller.types';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  authErrorResponses,
  errorResponseSchema,
} from '@/shared/api/dtos/error-response.dto';
import { withPageLimit } from '@/shared/api/dtos/page-limit.dto';
import { RefusalError } from '@/shared/api/utils/refusal-error';

/** The Invitations management page: the Active Church's offers within the caller's authority. */
export class InvitationController implements FastifyController {
  readonly prefix = '/invitations';

  private readonly invitationListManager: IInvitationListManager;
  private readonly ministryInvitationManager: IMinistryInvitationManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard;
  private readonly maxPageSize: number;

  constructor({
    invitationListManager,
    ministryInvitationManager,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
    maxPageSize,
  }: InvitationControllerDependencies) {
    this.invitationListManager = invitationListManager;
    this.ministryInvitationManager = ministryInvitationManager;
    this.activeChurchResolver = activeChurchResolver;
    this.sessionGateway = sessionGateway;
    this.authorityGuard = authorityGuard;
    this.maxPageSize = maxPageSize;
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
    // An admin offer has no Ministry, so only who reaches the whole Church passes.
    const mayChangeAdminOffers = (request: FastifyRequest) => {
      const { churchId } = request;
      return assertPermission({
        authorityGuard: this.authorityGuard,
        request,
        question: {
          permission: 'core:invitations.change',
          record: { churchId, ministryId: null, ministryAccessLevel: null },
        },
      });
    };

    app.get(
      '/',
      {
        schema: {
          tags: ['invitations'],
          operationId: 'listInvitations',
          summary: 'List invitations',
          description:
            "List the Active Church's invitations still on the way in. Open rows (pending and expired) come first, soonest expiry first, so expired ones lead; closed rows follow, newest closed first by their recorded decline or revoke time, with rows lacking that time last; kind then id break ties, and the cursor resumes from that exact position. `status` takes one or more comma-separated words: `pending` (not yet expired), `expired` (pending past its expiry) and `closed` (declined or revoked); it defaults to `pending,expired`. Accepted invitations are never listed, and any other word is a validation error. Each row's `displayStatus` is one of those three words; closed rows carry the closure facts that were recorded. Status, Ministry, invited-as and email filters combine before pagination. `counts` gives `pending`, `expired` and `closed` for the caller's whole scope: it ignores the filters and the cursor, so every page repeats the same values. A ChurchAdmin sees every Ministry offer and admin Church grant; a Ministry leader sees only Ministry offers in the Ministries they lead.",
          querystring: withPageLimit({
            querystring: invitationListQuerystringSchema,
            maxPageSize: this.maxPageSize,
          }),
          response: {
            200: invitationListResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const caller = requestCaller({ request });
        const visibleTo = await requireListAccess({
          permission: 'core:invitations.view',
          authorityGuard: this.authorityGuard,
          request,
        });
        const { cursor, limit, ...filters } = request.query;
        const page = await this.invitationListManager.list({
          ...caller,
          visibleTo,
          filters,
          cursor,
          limit,
        });
        return reply.send(invitationListMapper.toResponse(page));
      },
    );

    app.get(
      '/:kind/:id',
      {
        schema: {
          tags: ['invitations'],
          operationId: 'getInvitation',
          summary: 'Read one invitation',
          description:
            "Read one offer of the Active Church by its row identity `(kind, id)`, in any status, accepted included. It carries the list row's facts: Roles, inviter, when it was created and expires, the email delivery state, the last email actually sent, the last resend actually sent (absent if never resent), the display status, the closure facts that were recorded (actor, time, reason; for an accepted offer, who accepted and when), and the caller's `canResend`/`canRevoke`. The scope matches the list: a ChurchAdmin reads every Ministry offer and admin Church grant with the Church access level; a Ministry leader reads only Ministry offers in the Ministries they lead, never the Church-wide level. A missing, other-Church or out-of-scope offer is the same 404.",
          params: invitationReadParamsSchema,
          response: {
            200: invitationDetailResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const caller = requestCaller({ request });
        const visibleTo = await requireListAccess({
          permission: 'core:invitations.view',
          authorityGuard: this.authorityGuard,
          request,
        });
        const { kind, id } = request.params;
        const invitation = await this.invitationListManager.get({
          ...caller,
          visibleTo,
          kind,
          id,
        });
        if (!invitation) throw new RefusalError({ code: 'NOT_FOUND' });
        return reply.send(invitationListMapper.toItemResponse(invitation));
      },
    );

    app.post(
      '/admin',
      {
        schema: {
          tags: ['invitations'],
          operationId: 'mintAdminInvitation',
          summary: 'Invite a ChurchAdmin',
          description:
            'Invite an address to the Active Church as an Admin. With no pending Church Invitation for the address, creates one (201). A pending member-level Church Invitation is raised to Admin in place, keeping its Ministry Invitations and restarting its validity (200). Either way one invitation email is queued. ChurchAdmins only.',
          body: mintAdminInvitationBodySchema,
          response: {
            200: adminInvitationResponseSchema,
            201: adminInvitationResponseSchema,
            ...authErrorResponses,
            409: mintAdminInvitationConflictSchema,
          },
        },
        preHandler: mayChangeAdminOffers,
      },
      async (request, reply) => {
        const caller = requestCaller({ request });
        const { churchId, userId: inviterId } = caller;
        const { email } = request.body;
        const invitation = await this.ministryInvitationManager.mintAdmin({
          churchId,
          inviterId,
          email,
        });
        return reply
          .status(invitation.outcome === 'created' ? 201 : 200)
          .send(adminInvitationMapper.toResponse(invitation));
      },
    );

    app.post(
      '/church/:invitationId/resend',
      {
        schema: {
          tags: ['invitations'],
          operationId: 'resendChurchInvitation',
          summary: 'Resend a Church Invitation',
          description:
            'Queue one fresh invitation email for a pending or expired admin Church offer and restart its validity on the Church lifetime, aligning every still-pending Ministry Invitation sharing it. Recipient, inviter, IDs, grants and Roles are kept. The throttle counters belong to the Church Invitation only. ChurchAdmins only; a missing or other-Church target is 404; 409 INVITATION_NOT_PENDING when already accepted, declined or revoked; 429 when the cooldown or daily cap applies.',
          params: z.object({ invitationId: z.string().min(1) }),
          response: {
            200: churchInvitationResendResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
            409: errorResponseSchema,
            429: errorResponseSchema,
          },
        },
        preHandler: mayChangeAdminOffers,
      },
      async (request, reply) => {
        const caller = requestCaller({ request });
        const { churchId } = caller;
        const { invitationId } = request.params;
        const resent = await this.ministryInvitationManager.resendChurch({
          churchId,
          churchInvitationId: invitationId,
        });
        if (!resent) throw new RefusalError({ code: 'NOT_FOUND' });
        return reply.send(churchInvitationResendMapper.toResponse(resent));
      },
    );

    app.post(
      '/church/:invitationId/revoke',
      {
        schema: {
          tags: ['invitations'],
          operationId: 'revokeChurchInvitation',
          summary: 'Revoke a Church Invitation',
          description:
            'Revoke a pending or expired Church offer together with every still-pending Ministry Invitation sharing it (expired included), recording the caller, one time and the reason `manual` on each; the body takes no actor or reason. Accepted, declined and revoked Ministry Invitations, Roles and Memberships are untouched and no notice is sent. ChurchAdmins only; a missing or other-Church target is 404; 409 INVITATION_NOT_PENDING when already accepted, declined or revoked.',
          params: z.object({ invitationId: z.string().min(1) }),
          response: {
            204: z.null(),
            ...authErrorResponses,
            404: errorResponseSchema,
            409: errorResponseSchema,
          },
        },
        preHandler: mayChangeAdminOffers,
      },
      async (request, reply) => {
        const caller = requestCaller({ request });
        const { churchId, userId: callerId } = caller;
        const { invitationId } = request.params;
        const revoked = await this.ministryInvitationManager.revokeChurch({
          churchId,
          churchInvitationId: invitationId,
          callerId,
        });
        if (!revoked) throw new RefusalError({ code: 'NOT_FOUND' });
        return reply.status(204).send(null);
      },
    );
  }
}
