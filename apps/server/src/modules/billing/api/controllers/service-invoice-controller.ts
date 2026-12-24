import {
  serviceInvoiceDownloadResponseSchema,
  serviceInvoiceParamsSchema,
} from '../dtos/service-invoice.dto';
import type { ServiceInvoiceControllerDependencies } from './service-invoice-controller.types';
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

/** Baixar nota fiscal: the Service Invoice of one of the Active Church's Bills. */
export class ServiceInvoiceController implements FastifyController {
  readonly prefix = '/billing/bills';

  private readonly billInvoiceReader: ServiceInvoiceControllerDependencies['billInvoiceReader'];
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard<BillingPermissionQuestion>;

  constructor({
    billInvoiceReader,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
  }: ServiceInvoiceControllerDependencies) {
    this.billInvoiceReader = billInvoiceReader;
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
      '/:billId/service-invoice',
      {
        schema: {
          tags: ['billing'],
          operationId: 'getServiceInvoiceDownload',
          summary: "Download a Bill's Service Invoice (nota fiscal)",
          description:
            "The PDF link of the Bill's Service Invoice, asked of the provider for this answer. It is never stored, logged or cached (`Cache-Control: no-store`): open it at once and ask again next time. A Bill with no valid invoice, or whose provider can't be asked (billing is off), is refused as `SERVICE_INVOICE_NOT_AVAILABLE`. A Bill of another Church is not found. Only who may see the Church's bills: the Owner and Finance.",
          params: serviceInvoiceParamsSchema,
          response: {
            200: serviceInvoiceDownloadResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
            409: errorResponseSchema,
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
        const download = await this.billInvoiceReader.openDownload({
          churchId,
          billId,
        });
        if (download.kind === 'not-found') {
          throw new RefusalError({ code: 'NOT_FOUND' });
        }
        if (download.kind === 'not-available') {
          throw new RefusalError({ code: 'SERVICE_INVOICE_NOT_AVAILABLE' });
        }
        const { pdfUrl } = download;
        return reply
          .header('Cache-Control', 'private, no-store')
          .send({ billId, pdfUrl });
      },
    );
  }
}
