import { z } from 'zod';
import { startPixAutomaticResponseSchema } from '../dtos/pix-automatic.dto';
import type { PixAutomaticControllerDependencies } from './pix-automatic-controller.types';
import type { IPixAutomaticManager } from '@/modules/billing/domain/contracts/application/pix-automatic-manager';
import type { BillingPermissionQuestion } from '@/modules/billing/domain/permissions/billing-access';
import { registerActiveChurchPreValidation } from '@/modules/core/api/auth/active-church-pre-validation';
import { assertPermission } from '@/modules/core/api/auth/permission-access';
import { requestCaller } from '@/modules/core/api/utils/request-caller';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  authErrorResponses,
  errorResponseSchema,
} from '@/shared/api/dtos/error-response.dto';
import { RefusalError } from '@/shared/api/utils/refusal-error';

/**
 * Pix Automático for the Active Church (spec #1551 section 8), behind
 * `billing.pixAutomaticEnabled`, off until ticket 12 (#1796) proves it.
 */
export class PixAutomaticController implements FastifyController {
  readonly prefix = '/billing/pix-automatic';

  private readonly pixAutomaticManager: IPixAutomaticManager | null;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard<BillingPermissionQuestion>;

  constructor({
    pixAutomaticManager,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
  }: PixAutomaticControllerDependencies) {
    this.pixAutomaticManager = pixAutomaticManager;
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
    app.post(
      '/',
      {
        schema: {
          tags: ['billing'],
          operationId: 'startPixAutomatic',
          summary: 'Pay the current Bill and turn on Pix Automático',
          description:
            "\"Pagar e ativar\": creates the Pix Automático authorization whose first payment is the Church's latest unpaid Bill, and answers its Pix QR code; paying it pays the Bill and activates the authorization, and each later Bill is then settled by the payer's bank on its due day. The Bill's ordinary charge is cancelled first, so it has one payable charge. Asked again while the authorization is pending, it answers the same QR code. Refused as `PIX_AUTOMATIC_OFF` while the deployment's setting is off, as `PIX_AUTOMATIC_ACTIVE` while an authorization is active, and as `BILL_NOT_PAYABLE` with no unpaid Bill to pay. Only who may change the Church's bills: the Owner and Finance.",
          response: {
            200: startPixAutomaticResponseSchema,
            ...authErrorResponses,
            409: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { churchId } = requestCaller({ request });
        await assertPermission({
          authorityGuard: this.authorityGuard,
          request,
          question: {
            permission: 'billing:bills.change',
            record: { churchId },
          },
        });
        const manager = this.pixAutomaticManager;
        if (!manager) throw new RefusalError({ code: 'PIX_AUTOMATIC_OFF' });
        const outcome = await manager.start({ churchId });
        if (outcome.kind === 'off') {
          throw new RefusalError({ code: 'PIX_AUTOMATIC_OFF' });
        }
        if (outcome.kind === 'active') {
          throw new RefusalError({ code: 'PIX_AUTOMATIC_ACTIVE' });
        }
        if (outcome.kind === 'not-payable') {
          throw new RefusalError({ code: 'BILL_NOT_PAYABLE' });
        }
        const { billId, totalCentavos, pix } = outcome;
        return reply.send({ billId, totalCentavos, pix });
      },
    );
    app.delete(
      '/',
      {
        schema: {
          tags: ['billing'],
          operationId: 'cancelPixAutomatic',
          summary: 'Turn off Pix Automático',
          description:
            "Cancels the Church's pending or active Pix Automático authorization at the provider; each Bill it was to settle gets an ordinary charge, paid by Pix or boleto. With none, it changes nothing. Refused as `PIX_AUTOMATIC_OFF` while the deployment's setting is off. Only who may change the Church's bills: the Owner and Finance.",
          response: {
            204: z.null(),
            ...authErrorResponses,
            409: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { churchId } = requestCaller({ request });
        await assertPermission({
          authorityGuard: this.authorityGuard,
          request,
          question: {
            permission: 'billing:bills.change',
            record: { churchId },
          },
        });
        const manager = this.pixAutomaticManager;
        if (!manager) throw new RefusalError({ code: 'PIX_AUTOMATIC_OFF' });
        const outcome = await manager.cancel({ churchId });
        if (outcome === 'off') {
          throw new RefusalError({ code: 'PIX_AUTOMATIC_OFF' });
        }
        return reply.status(204).send(null);
      },
    );
  }
}
