import type { AppConfig } from '@church/app-config';
import type { IVolunteerTransferManager } from '../../domain/contracts/application/volunteer-transfer-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';
import { requireRedeemer } from '../auth/require-redeemer';
import {
  confirmTransferBodySchema,
  confirmTransferOutcomeResponseSchema,
  ministryInvitationRedemptionParamsSchema,
  rateLimitedResponseSchema,
  redemptionMapper,
  transferPreviewResponseSchema,
  unauthorizedResponseSchema,
  unavailableRedemptionResponseSchema,
} from '../dtos/redemption.dto';
import {
  isRefusedInvitationOutcome,
  refuseInvitationOutcome,
} from '../utils/refuse-invitation-outcome';
import type { VolunteerTransferControllerDependencies } from './volunteer-transfer-controller.types';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { errorResponseSchema } from '@/shared/api/dtos/error-response.dto';
import { serviceUnavailableResponseSchema } from '@/shared/api/dtos/service-unavailable.dto';
import { assertNotRateLimited } from '@/shared/api/utils/rate-limit';

/**
 * Volunteer Transfer (spec §8) — reachable only from a redemption that hit
 * the cross-Church split (§8.9). Authenticated, no Active Church required.
 */
export class VolunteerTransferController implements FastifyController {
  readonly prefix = '/redemption';

  private readonly volunteerTransferManager: IVolunteerTransferManager;
  private readonly sessionGateway: SessionGateway;
  private readonly rateLimit: AppConfig['volunteerTransferRateLimit'];

  constructor({
    volunteerTransferManager,
    sessionGateway,
    config,
  }: VolunteerTransferControllerDependencies) {
    this.sessionGateway = sessionGateway;
    this.volunteerTransferManager = volunteerTransferManager;
    this.rateLimit = config.volunteerTransferRateLimit;
  }

  // named-parameters-ignore: Fastify plugin signature (instance, opts); registered through app.register
  registerRoutes(
    app: FastifyTypedInstance,
    _opts: Record<string, unknown>,
  ): void {
    app.get(
      '/transfer/:invitationId/preview',
      {
        schema: {
          tags: ['redemption'],
          operationId: 'getVolunteerTransferPreview',
          summary: 'Preview a Volunteer Transfer',
          description:
            'Preview the effect of a Volunteer Transfer triggered by a cross-Church Ministry Invitation redemption: the Church Memberships that would end and the Assignments that would be withdrawn.',
          params: ministryInvitationRedemptionParamsSchema,
          response: {
            200: transferPreviewResponseSchema,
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
        const preview = await this.volunteerTransferManager.getTransferPreview({
          ministryInvitationId: params.invitationId,
          userId: redeemer.userId,
        });
        return reply.send(redemptionMapper.transferPreviewToResponse(preview));
      },
    );

    app.post(
      '/transfer/:invitationId/confirm',
      {
        schema: {
          tags: ['redemption'],
          operationId: 'confirmVolunteerTransfer',
          summary: 'Confirm a Volunteer Transfer',
          description:
            "Confirm the Volunteer Transfer, retiring the User's Volunteer profile in the source Church and creating a fresh one in the destination Church. Somebody the invitation is not for is refused with 403; one that is unknown, expired, revoked or already used is 404.",
          params: ministryInvitationRedemptionParamsSchema,
          body: confirmTransferBodySchema,
          response: {
            200: confirmTransferOutcomeResponseSchema,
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
        // Per person, so one person's password guesses never block another's.
        assertNotRateLimited({
          bucket: 'volunteer-transfer-confirm',
          key: redeemer.userId,
          limit: this.rateLimit,
        });
        const params = request.params;
        const body = request.body;
        const outcome = await this.volunteerTransferManager.confirmTransfer({
          ministryInvitationId: params.invitationId,
          userId: redeemer.userId,
          destinationChurchName: body.destinationChurchName,
          password: body.password,
          idempotencyKey: body.idempotencyKey,
        });
        if (isRefusedInvitationOutcome(outcome)) {
          return refuseInvitationOutcome({ reply, request, outcome });
        }
        return reply.send(outcome);
      },
    );
  }
}
