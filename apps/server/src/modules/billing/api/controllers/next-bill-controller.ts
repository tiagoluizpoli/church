import {
  nextBillResponseSchema,
  previewNextBillBodySchema,
} from '../dtos/next-bill.dto';
import type { NextBillControllerDependencies } from './next-bill-controller.types';
import type { INextBillPreviewer } from '@/modules/billing/domain/contracts/application/next-bill-previewer';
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

/** The Active Church's next Bill, beside its Modules: who may see bills only. */
export class NextBillController implements FastifyController {
  readonly prefix = '/church-settings/modules/next-bill';

  private readonly nextBillPreviewer: INextBillPreviewer;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard<BillingPermissionQuestion>;

  constructor({
    nextBillPreviewer,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
  }: NextBillControllerDependencies) {
    this.nextBillPreviewer = nextBillPreviewer;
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
      '',
      {
        schema: {
          tags: ['church-settings'],
          operationId: 'previewNextBill',
          summary: "Preview the Active Church's next Bill",
          description:
            "The Bill issued on the 1st of next month in the Church's time zone, as its Modules stand or as the proposed changes would leave them once confirmed: its issue and due dates, the member count and Member Range that price it, one line per Module charged (the full month it covers, or the pro-rated rest of this month) in centavos rounded line by line, notes for Modules still in their Trial on that 1st, the last day of every Trial running today (`runningTrials`), and the total. A month a Courtesy leaves without a Bill answers `noBillReason: courtesy`, with no line. Changes nothing. A Module that doesn't exist or is always on is refused as not switchable, and a next Bill whose line has no price in effect on its 1st is refused as `BILL_PRICE_MISSING`, with no line invented; the Platform Operator gets an error report. Only who may see the Church's bills: the Owner and Finance.",
          body: previewNextBillBodySchema,
          response: {
            200: nextBillResponseSchema,
            ...authErrorResponses,
            409: errorResponseSchema,
            422: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { churchId } = requestCaller({ request });
        const { authorityGuard } = this;
        const question = {
          permission: 'billing:bills.view',
          record: { churchId },
        } as const;
        await assertPermission({ authorityGuard, request, question });
        const outcome = await this.nextBillPreviewer.preview({
          churchId,
          changes: request.body.changes,
        });
        if (outcome.kind === 'not-switchable') {
          throw new RefusalError({ code: 'MODULE_NOT_SWITCHABLE' });
        }
        if (outcome.kind === 'price-missing') {
          throw new RefusalError({ code: 'BILL_PRICE_MISSING' });
        }
        const { memberRange, ...bill } = outcome.bill;
        const { from, upTo } = memberRange;
        return reply.send({
          ...bill,
          memberRange: { from, upTo },
          runningTrials: outcome.runningTrials,
          ...(outcome.kind === 'no-bill' && { noBillReason: 'courtesy' }),
        });
      },
    );
  }
}
