import {
  billingResponseSchema,
  billStatusParamsSchema,
  billStatusResponseSchema,
  billsPageResponseSchema,
  listBillsQuerystringSchema,
} from '../dtos/billing.dto';
import type { BillingControllerDependencies } from './billing-controller.types';
import type { IBillingReader } from '@/modules/billing/domain/contracts/application/billing-reader';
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

const ONLY_OWNER_AND_FINANCE =
  "Only who may see the Church's bills: the Owner and Finance.";

/** Faturamento: the Active Church's current Bill, its alerts, and its past Bills. */
export class BillingController implements FastifyController {
  readonly prefix = '/billing';

  private readonly billingReader: IBillingReader;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard<BillingPermissionQuestion>;

  constructor({
    billingReader,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
  }: BillingControllerDependencies) {
    this.billingReader = billingReader;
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
          operationId: 'getBilling',
          summary: "The Active Church's Faturamento",
          description: `This month's Bill in the Church's time zone, or null: its total, month, issued and due days, lines, standing and whether Pagar agora is offered (unpaid with a payable charge, never R$ 0 or forgiven). Overdue is unpaid past its due day. \`billCounts\` counts every unpaid Bill of the Church, whatever its month, as open or overdue, never both. The payment method (Pix Automático while it is active) and Pix Automático's state, null while the deployment's setting is off or it has no payment provider: not set up (never, cancelled, or a QR code nobody paid), pending its first payment, active, or stopped (the bank refused it, or it expired or was revoked at the bank after it worked). The Member Range alerts (approaching the next Range, with what each paid Module costs now and there; crossed into a higher one) while a paid Module is on. The next Bill is \`previewNextBill\`'s. \`isBillingOff\` says the deployment has no payment provider: then no Bill is overdue and Pagar agora is never offered. Each Bill's Service Invoice (nota fiscal) by its last saved state; \`showsServiceInvoices\` is false while invoices are off and no Bill of the Church has one. Calls no provider. ${ONLY_OWNER_AND_FINANCE}`,
          response: {
            200: billingResponseSchema,
            ...authErrorResponses,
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
        const overview = await this.billingReader.read({ churchId });
        const alerts = overview.alerts.map((notice) =>
          notice.kind === 'approaching'
            ? {
                kind: notice.kind,
                nextRange: {
                  from: notice.nextRange.from,
                  upTo: notice.nextRange.upTo,
                },
                modules: notice.modules,
              }
            : {
                kind: notice.kind,
                memberRange: {
                  from: notice.memberRange.from,
                  upTo: notice.memberRange.upTo,
                },
                previousRange: {
                  from: notice.previousRange.from,
                  upTo: notice.previousRange.upTo,
                },
              },
        );
        return reply.send({ ...overview, alerts });
      },
    );
    app.get(
      '/bills',
      {
        schema: {
          tags: ['billing'],
          operationId: 'listBills',
          summary: "The Active Church's past Bills",
          description: `One page of the Church's Bills before this month (this month's is \`getBilling\`'s), latest month first, each with its standing and whether Pagar agora is offered. Pass \`nextCursor\` as \`cursor\` for the next page. Each Bill's Service Invoice (nota fiscal) by its last saved state; \`showsServiceInvoices\` is false while invoices are off and no Bill of the Church has one. Calls no provider. ${ONLY_OWNER_AND_FINANCE}`,
          querystring: listBillsQuerystringSchema,
          response: {
            200: billsPageResponseSchema,
            ...authErrorResponses,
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
        const { limit, cursor } = request.query;
        const page = await this.billingReader.listBills({
          churchId,
          limit,
          ...(cursor && { cursor }),
        });
        return reply.send(page);
      },
    );
    app.get(
      '/bills/:billId/status',
      {
        schema: {
          tags: ['billing'],
          operationId: 'getBillStatus',
          summary: "Whether one of the Active Church's Bills is paid",
          description: `The Bill's stored status and nothing else, for a window that waits for a payment to ask again every few seconds. Calls no provider. A Bill of another Church is not found. ${ONLY_OWNER_AND_FINANCE}`,
          params: billStatusParamsSchema,
          response: {
            200: billStatusResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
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
        const { billId } = request.params;
        const status = await this.billingReader.findBillStatus({
          churchId,
          billId,
        });
        if (status === null) throw new RefusalError({ code: 'NOT_FOUND' });
        return reply.send({ status });
      },
    );
  }
}
