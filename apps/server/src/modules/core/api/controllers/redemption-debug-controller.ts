import type { IRedemptionManager } from '../../domain/contracts/application/redemption-manager';
import {
  churchInvitationRedemptionParamsSchema,
  debugInvitationLinkQuerystringSchema,
  debugInvitationLinkResponseSchema,
  debugVerificationCodeResponseSchema,
  unavailableRedemptionResponseSchema,
} from '../dtos/redemption.dto';
import type { RedemptionDebugControllerDependencies } from './redemption-debug-controller.types';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { debugEndpointsEnabled } from '@/shared/api/utils/debug-endpoints';
import { RefusalError } from '@/shared/api/utils/refusal-error';

/**
 * Non-production redemption read-backs that bypass email delivery; no route
 * is registered unless debug endpoints are enabled.
 */
export class RedemptionDebugController implements FastifyController {
  readonly prefix = '/redemption';

  private readonly redemptionManager: IRedemptionManager;

  constructor({ redemptionManager }: RedemptionDebugControllerDependencies) {
    this.redemptionManager = redemptionManager;
  }

  // named-parameters-ignore: Fastify plugin signature (instance, opts); registered through app.register
  registerRoutes(
    app: FastifyTypedInstance,
    _opts: Record<string, unknown>,
  ): void {
    if (debugEndpointsEnabled()) {
      app.get(
        '/church/:invitationId/debug-code',
        {
          schema: {
            tags: ['redemption-debug'],
            operationId: 'debugGetChurchInvitationVerificationCode',
            summary: 'Get a Church Invitation verification code (debug)',
            description:
              'Non-production only: read back the verification code sent for a Church Invitation, bypassing email delivery.',
            params: churchInvitationRedemptionParamsSchema,
            response: {
              200: debugVerificationCodeResponseSchema,
              404: unavailableRedemptionResponseSchema,
            },
          },
        },
        async (request, reply) => {
          const params = request.params;
          const code = await this.redemptionManager.getDebugVerificationCode({
            churchInvitationId: params.invitationId,
          });
          if (!code) throw new RefusalError({ code: 'INVITATION_UNAVAILABLE' });
          return reply.send({ code });
        },
      );
      app.get(
        '/debug-invitation-link',
        {
          schema: {
            tags: ['redemption-debug'],
            operationId: 'debugGetInvitationLink',
            summary: 'Get the joining link last emailed to an address (debug)',
            description:
              'Non-production only: read back the joining link of the latest invitation email captured for an address, bypassing email delivery.',
            querystring: debugInvitationLinkQuerystringSchema,
            response: {
              200: debugInvitationLinkResponseSchema,
              404: unavailableRedemptionResponseSchema,
            },
          },
        },
        async (request, reply) => {
          const { email } = request.query;
          const redemptionUrl =
            await this.redemptionManager.getDebugInvitationLink({ email });
          if (!redemptionUrl)
            throw new RefusalError({ code: 'INVITATION_UNAVAILABLE' });
          return reply.send({ redemptionUrl });
        },
      );
    }
  }
}
