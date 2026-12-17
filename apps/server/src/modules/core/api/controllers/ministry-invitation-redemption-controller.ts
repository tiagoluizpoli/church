import type { AppConfig } from '@church/app-config';
import type { IRedemptionManager } from '../../domain/contracts/application/redemption-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';
import { requireRedeemer } from '../auth/require-redeemer';
import {
  acceptExistingMemberBodySchema,
  authenticatedInvitationStatusResponseSchema,
  declineOutcomeResponseSchema,
  existingMemberOutcomeResponseSchema,
  ministryInvitationRedemptionParamsSchema,
  rateLimitedResponseSchema,
  redemptionMapper,
  unauthorizedResponseSchema,
} from '../dtos/redemption.dto';
import type { MinistryInvitationRedemptionControllerDependencies } from './ministry-invitation-redemption-controller.types';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { serviceUnavailableResponseSchema } from '@/shared/api/dtos/service-unavailable.dto';
import { assertNotRateLimited } from '@/shared/api/utils/rate-limit';

/**
 * Ministry Invitation redemption by its authenticated recipient: status,
 * accept and decline.
 */
export class MinistryInvitationRedemptionController
  implements FastifyController
{
  readonly prefix = '/redemption';

  private readonly redemptionManager: IRedemptionManager;
  private readonly sessionGateway: SessionGateway;
  private readonly rateLimit: AppConfig['redemptionRateLimit']['perPerson'];

  constructor({
    redemptionManager,
    sessionGateway,
    config,
  }: MinistryInvitationRedemptionControllerDependencies) {
    this.sessionGateway = sessionGateway;
    this.redemptionManager = redemptionManager;
    this.rateLimit = config.redemptionRateLimit.perPerson;
  }

  // named-parameters-ignore: Fastify plugin signature (instance, opts); registered through app.register
  registerRoutes(
    app: FastifyTypedInstance,
    _opts: Record<string, unknown>,
  ): void {
    app.get(
      '/ministry/:invitationId',
      {
        schema: {
          tags: ['redemption'],
          operationId: 'getMinistryInvitationStatus',
          summary: 'Get a Ministry Invitation status',
          description:
            "Get an authenticated User's redeemable status and preview for a Ministry Invitation.",
          params: ministryInvitationRedemptionParamsSchema,
          response: {
            200: authenticatedInvitationStatusResponseSchema,
            401: unauthorizedResponseSchema,
            503: serviceUnavailableResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const redeemer = await requireRedeemer({
          sessionGateway: this.sessionGateway,
          request,
        });
        const params = request.params;
        const status =
          await this.redemptionManager.getAuthenticatedInvitationStatus({
            ministryInvitationId: params.invitationId,
            userId: redeemer.userId,
          });
        return reply.send(
          redemptionMapper.ministryInvitationStatusToResponse(status),
        );
      },
    );

    app.post(
      '/ministry/:invitationId/accept',
      {
        schema: {
          tags: ['redemption'],
          operationId: 'acceptMinistryInvitation',
          summary: 'Accept a Ministry Invitation as an existing Church Member',
          description:
            'Accept a Ministry Invitation as an already-authenticated existing Church Member, granting the stated Ministry Access Level and Roles.',
          params: ministryInvitationRedemptionParamsSchema,
          body: acceptExistingMemberBodySchema,
          response: {
            200: existingMemberOutcomeResponseSchema,
            401: unauthorizedResponseSchema,
            429: rateLimitedResponseSchema,
            503: serviceUnavailableResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const redeemer = await requireRedeemer({
          sessionGateway: this.sessionGateway,
          request,
        });
        // Once signed in, the account is the key (#1583).
        assertNotRateLimited({
          bucket: 'invitation-ministry-accept',
          key: redeemer.userId,
          limit: this.rateLimit,
        });
        const params = request.params;
        const body = request.body;
        const outcome = await this.redemptionManager.acceptExistingMember({
          ministryInvitationId: params.invitationId,
          userId: redeemer.userId,
          sessionCookie: redeemer.sessionCookie,
          idempotencyKey: body.idempotencyKey,
          reviewToken: body.reviewToken,
        });
        return reply.send(outcome);
      },
    );

    app.post(
      '/ministry/:invitationId/decline',
      {
        schema: {
          tags: ['redemption'],
          operationId: 'declineMinistryInvitation',
          summary: 'Decline a Ministry Invitation',
          description:
            'Decline a Ministry Invitation as its authenticated recipient, also declining a chained Church Invitation if one is paired with it.',
          params: ministryInvitationRedemptionParamsSchema,
          response: {
            200: declineOutcomeResponseSchema,
            401: unauthorizedResponseSchema,
            429: rateLimitedResponseSchema,
            503: serviceUnavailableResponseSchema,
          },
        },
      },
      // Authenticated Ministry decline: the invitation's own `kind` decides
      // whether the chained pair is rejected alongside it (spec §7.3).
      async (request, reply) => {
        const redeemer = await requireRedeemer({
          sessionGateway: this.sessionGateway,
          request,
        });
        // Once signed in, the account is the key (#1583).
        assertNotRateLimited({
          bucket: 'invitation-ministry-decline',
          key: redeemer.userId,
          limit: this.rateLimit,
        });
        const outcome = await this.redemptionManager.declineInvitation({
          ministryInvitationId: request.params.invitationId,
          userId: redeemer.userId,
          sessionCookie: redeemer.sessionCookie,
        });
        reply.send(outcome);
      },
    );
  }
}
