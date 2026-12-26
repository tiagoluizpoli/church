import { billingStandingResponseSchema } from '../dtos/billing-standing.dto';
import type { BillingStandingControllerDependencies } from './billing-standing-controller.types';
import type { IBillingStanding } from '@/modules/billing/domain/contracts/application/billing-standing';
import type { BillingPermissionQuestion } from '@/modules/billing/domain/permissions/billing-access';
import { registerActiveChurchPreValidation } from '@/modules/core/api/auth/active-church-pre-validation';
import { assertPermission } from '@/modules/core/api/auth/permission-access';
import { requestCaller } from '@/modules/core/api/utils/request-caller';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { authErrorResponses } from '@/shared/api/dtos/error-response.dto';

/** The Active Church's overdue Bills and Grace Period dates: who may see bills only. */
export class BillingStandingController implements FastifyController {
  readonly prefix = '/billing/standing';

  private readonly billingStanding: IBillingStanding;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard<BillingPermissionQuestion>;

  constructor({
    billingStanding,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
  }: BillingStandingControllerDependencies) {
    this.billingStanding = billingStanding;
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
    app.get(
      '',
      {
        schema: {
          tags: ['billing'],
          operationId: 'getBillingStanding',
          summary: "The Active Church's overdue Bills",
          description:
            "Every overdue Bill of the Active Church, oldest due day first, with its amount in centavos, the days it is late and its Grace Period dates in the Church's time zone: the due day, the first notice, the reminder, the last notice and the day its paid Modules lock (`lockOn`, from 00:00). A Bill is overdue once two business days (Monday to Friday, no holidays) have passed after its last on-time day, the due day moved to Monday off a weekend; a Bill reopened by a refund or a lost chargeback is overdue from the day we learnt it. `nothingToLock` says no paid Module is on, so no Lock is threatened. `lockedModulesOffOn` is the 1st on which its locked Modules are turned off unless it pays: next month's, or this month's while that turn-off still waits for a running time block; null with nothing overdue. Nothing overdue answers an empty list, as does a deployment whose billing is off. The Lock state itself is in the caller's capabilities. Only who may see the Church's bills: the Owner and Finance.",
          response: {
            200: billingStandingResponseSchema,
            ...authErrorResponses,
          },
        },
      },
      async (request, reply) => {
        const { churchId } = requestCaller({ request });
        const question = {
          permission: 'billing:bills.view',
          record: { churchId },
        } as const;
        await assertPermission({
          authorityGuard: this.authorityGuard,
          request,
          question,
        });
        const standing = await this.billingStanding.getStanding({
          churchId,
          logError: (message) => request.log.error(message),
        });
        return reply.send(standing);
      },
    );
  }
}
