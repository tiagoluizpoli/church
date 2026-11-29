import { MinistryInvitationId } from '../../domain/branded-ids';
import type { IVolunteerTransferManager } from '../../domain/contracts/application/volunteer-transfer-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure';
import type { FastifyTypedInstance } from '../../main/fastify/types';
import { requireRedeemer } from '../auth/require-redeemer';
import type { FastifyController } from '../contracts/fastify-controller';
import {
  confirmTransferBodySchema,
  confirmTransferOutcomeResponseSchema,
  redemptionMapper,
  redemptionParamsSchema,
  transferPreviewResponseSchema,
  unauthorizedResponseSchema,
} from '../dtos/redemption.dto';
import { serviceUnavailableResponseSchema } from '../dtos/service-unavailable.dto';
import type { VolunteerTransferControllerDependencies } from './volunteer-transfer-controller.types';

/**
 * Volunteer Transfer (spec §8) — reachable only from a redemption that hit
 * the cross-Church split (§8.9). Authenticated, no Active Church required.
 */
export class VolunteerTransferController implements FastifyController {
  readonly prefix = '/redemption';

  private readonly volunteerTransferManager: IVolunteerTransferManager;
  private readonly sessionGateway: SessionGateway;

  constructor({
    volunteerTransferManager,
    sessionGateway,
  }: VolunteerTransferControllerDependencies) {
    this.sessionGateway = sessionGateway;
    this.volunteerTransferManager = volunteerTransferManager;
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
          params: redemptionParamsSchema,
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
          ministryInvitationId: MinistryInvitationId.from(params.invitationId),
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
            "Confirm the Volunteer Transfer, retiring the User's Volunteer profile in the source Church and creating a fresh one in the destination Church.",
          params: redemptionParamsSchema,
          body: confirmTransferBodySchema,
          response: {
            200: confirmTransferOutcomeResponseSchema,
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
        const body = request.body;
        const outcome = await this.volunteerTransferManager.confirmTransfer({
          ministryInvitationId: MinistryInvitationId.from(params.invitationId),
          userId: redeemer.userId,
          destinationChurchName: body.destinationChurchName,
          password: body.password,
          idempotencyKey: body.idempotencyKey,
        });
        return reply.send(outcome);
      },
    );
  }
}
