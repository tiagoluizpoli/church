import type { AppConfig } from '@church/app-config';
import type { IRedemptionManager } from '../../domain/contracts/application/redemption-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';
import { VerificationCodeError } from '../../domain/errors/verification-code-error';
import { requireRedeemer } from '../auth/require-redeemer';
import {
  acceptExistingMemberBodySchema,
  churchInvitationAcceptOutcomeResponseSchema,
  churchInvitationRedemptionParamsSchema,
  churchInvitationReviewStatusResponseSchema,
  publicDeclineResponseSchema,
  rateLimitedResponseSchema,
  redeemNewUserBodySchema,
  redemptionMapper,
  redemptionOutcomeResponseSchema,
  redemptionPreviewResponseSchema,
  unauthorizedResponseSchema,
  unavailableRedemptionResponseSchema,
  verificationCodeRequestedResponseSchema,
} from '../dtos/redemption.dto';
import {
  isRefusedInvitationOutcome,
  refuseInvitationOutcome,
} from '../utils/refuse-invitation-outcome';
import type { ChurchInvitationRedemptionControllerDependencies } from './church-invitation-redemption-controller.types';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { errorResponseSchema } from '@/shared/api/dtos/error-response.dto';
import { serviceUnavailableResponseSchema } from '@/shared/api/dtos/service-unavailable.dto';
import {
  assertInvitationNotRateLimited,
  assertNotRateLimited,
} from '@/shared/api/utils/rate-limit';
import { RefusalError } from '@/shared/api/utils/refusal-error';

/**
 * Church Invitation redemption: the public, rate-limited new-User routes and
 * the signed-in review and accept of a plain Church Invitation.
 */
export class ChurchInvitationRedemptionController implements FastifyController {
  readonly prefix = '/redemption';

  private readonly redemptionManager: IRedemptionManager;
  private readonly rateLimit: AppConfig['redemptionRateLimit'];
  private readonly sessionGateway: SessionGateway;

  constructor({
    redemptionManager,
    sessionGateway,
    config,
  }: ChurchInvitationRedemptionControllerDependencies) {
    this.sessionGateway = sessionGateway;
    this.redemptionManager = redemptionManager;
    const { redemptionRateLimit } = config;
    this.rateLimit = redemptionRateLimit;
  }

  // named-parameters-ignore: Fastify plugin signature (instance, opts); registered through app.register
  registerRoutes(
    app: FastifyTypedInstance,
    _opts: Record<string, unknown>,
  ): void {
    app.get(
      '/church/:invitationId',
      {
        schema: {
          tags: ['redemption'],
          operationId: 'previewChurchInvitation',
          summary: 'Preview a Church Invitation',
          description:
            'Get the public, unauthenticated preview of a Church Invitation for an unregistered recipient.',
          params: churchInvitationRedemptionParamsSchema,
          response: {
            200: redemptionPreviewResponseSchema,
            404: unavailableRedemptionResponseSchema,
            429: rateLimitedResponseSchema,
          },
        },
      },
      async (request, reply) => {
        assertInvitationNotRateLimited({
          bucket: 'invitation-preview',
          invitationId: request.params.invitationId,
          ip: request.ip,
          limit: this.rateLimit,
        });
        const params = request.params;
        const preview = await this.redemptionManager.getPublicPreview({
          churchInvitationId: params.invitationId,
        });
        if (!preview)
          throw new RefusalError({ code: 'INVITATION_UNAVAILABLE' });
        return reply.send(redemptionMapper.publicPreviewToResponse(preview));
      },
    );

    app.post(
      '/church/:invitationId/code',
      {
        schema: {
          tags: ['redemption'],
          operationId: 'requestChurchInvitationVerificationCode',
          summary: 'Request a Church Invitation verification code',
          description:
            "Send a one-time verification code to the invited recipient's email so they can redeem their Church Invitation.",
          params: churchInvitationRedemptionParamsSchema,
          response: {
            200: verificationCodeRequestedResponseSchema,
            404: unavailableRedemptionResponseSchema,
            429: rateLimitedResponseSchema,
          },
        },
      },
      async (request, reply) => {
        assertInvitationNotRateLimited({
          bucket: 'invitation-code',
          invitationId: request.params.invitationId,
          ip: request.ip,
          limit: this.rateLimit,
        });
        const params = request.params;
        let sent: boolean;
        try {
          sent = await this.redemptionManager.requestVerificationCode({
            churchInvitationId: params.invitationId,
          });
        } catch (error) {
          if (error instanceof VerificationCodeError) {
            throw new RefusalError({ code: 'RATE_LIMITED' });
          }
          throw error;
        }
        if (!sent) throw new RefusalError({ code: 'INVITATION_UNAVAILABLE' });
        return reply.send({ status: 'sent' });
      },
    );

    app.post(
      '/church/:invitationId/redeem',
      {
        schema: {
          tags: ['redemption'],
          operationId: 'redeemChurchInvitation',
          summary: 'Redeem a Church Invitation as a new User',
          description:
            'Verify the code and create a new User account that redeems a Church Invitation, admitting it as a Church Member.',
          params: churchInvitationRedemptionParamsSchema,
          body: redeemNewUserBodySchema,
          response: {
            200: redemptionOutcomeResponseSchema,
            429: rateLimitedResponseSchema,
          },
        },
      },
      async (request, reply) => {
        assertInvitationNotRateLimited({
          bucket: 'invitation-redeem',
          invitationId: request.params.invitationId,
          ip: request.ip,
          limit: this.rateLimit,
        });
        const params = request.params;
        const body = request.body;
        const outcome = await this.redemptionManager.redeemNewUser({
          churchInvitationId: params.invitationId,
          name: body.name,
          password: body.password,
          code: body.code,
          idempotencyKey: body.idempotencyKey,
        });
        // Only committed outcomes carry a session; failures never set a cookie.
        if ('sessionCookie' in outcome) {
          const { sessionCookie, ...committed } = outcome;
          reply.header('set-cookie', sessionCookie);
          return reply.send(committed);
        }
        return reply.send(outcome);
      },
    );

    app.post(
      '/church/:invitationId/decline',
      {
        schema: {
          tags: ['redemption'],
          operationId: 'declineChurchInvitation',
          summary: 'Decline a Church Invitation',
          description:
            'Publicly decline a pending Church Invitation and any paired Ministry Invitation. Possession of the link authorizes it; no User or session is created.',
          params: churchInvitationRedemptionParamsSchema,
          response: {
            200: publicDeclineResponseSchema,
            404: unavailableRedemptionResponseSchema,
            429: rateLimitedResponseSchema,
          },
        },
      },
      async (request, reply) => {
        assertInvitationNotRateLimited({
          bucket: 'invitation-decline',
          invitationId: request.params.invitationId,
          ip: request.ip,
          limit: this.rateLimit,
        });
        const params = request.params;
        const outcome = await this.redemptionManager.declineChurchInvitation({
          churchInvitationId: params.invitationId,
        });
        if (outcome.kind === 'terminal-failure')
          throw new RefusalError({ code: 'INVITATION_UNAVAILABLE' });
        return reply.send(outcome);
      },
    );

    app.get(
      '/church/:invitationId/review',
      {
        schema: {
          tags: ['redemption'],
          operationId: 'getChurchInvitationReviewStatus',
          summary: 'Get a Church Invitation signed-in review status',
          description:
            "Get an authenticated User's review of a plain Church Invitation addressed to their email, or the Ministry Invitation whose review covers a paired offer.",
          params: churchInvitationRedemptionParamsSchema,
          response: {
            200: churchInvitationReviewStatusResponseSchema,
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
          await this.redemptionManager.getChurchInvitationReviewStatus({
            churchInvitationId: params.invitationId,
            userId: redeemer.userId,
          });
        return reply.send(
          redemptionMapper.churchReviewStatusToResponse(status),
        );
      },
    );

    app.post(
      '/church/:invitationId/accept',
      {
        schema: {
          tags: ['redemption'],
          operationId: 'acceptChurchInvitation',
          summary: 'Accept a Church Invitation as a signed-in User',
          description:
            'Accept the reviewed plain Church Invitation as the signed-in User it is addressed to, granting the Church Access Level and making that Church active. Somebody the invitation is not for is refused with 403; one that is unknown, expired or revoked is 404.',
          params: churchInvitationRedemptionParamsSchema,
          body: acceptExistingMemberBodySchema,
          response: {
            200: churchInvitationAcceptOutcomeResponseSchema,
            401: unauthorizedResponseSchema,
            403: errorResponseSchema,
            404: unavailableRedemptionResponseSchema,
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
          bucket: 'invitation-church-accept',
          key: redeemer.userId,
          limit: this.rateLimit.perPerson,
        });
        const params = request.params;
        const body = request.body;
        const outcome = await this.redemptionManager.acceptChurchInvitation({
          churchInvitationId: params.invitationId,
          userId: redeemer.userId,
          sessionCookie: redeemer.sessionCookie,
          idempotencyKey: body.idempotencyKey,
          reviewToken: body.reviewToken,
        });
        if (isRefusedInvitationOutcome(outcome)) {
          return refuseInvitationOutcome({ reply, request, outcome });
        }
        return reply.send(outcome);
      },
    );
  }
}
