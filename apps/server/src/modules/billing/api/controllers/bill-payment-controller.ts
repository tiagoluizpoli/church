import {
  billPaymentParamsSchema,
  billPaymentResponseSchema,
  billReceiptResponseSchema,
} from '../dtos/bill-payment.dto';
import type { BillPaymentControllerDependencies } from './bill-payment-controller.types';
import type { IBillPaymentReader } from '@/modules/billing/domain/contracts/application/bill-payment-reader';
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

/** Pagar agora: how to pay one of the Active Church's Bills, and its receipt once paid. */
export class BillPaymentController implements FastifyController {
  readonly prefix = '/billing/bills';

  private readonly billPaymentReader: IBillPaymentReader | null;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard<BillingPermissionQuestion>;

  constructor({
    billPaymentReader,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
  }: BillPaymentControllerDependencies) {
    this.billPaymentReader = billPaymentReader;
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
      '/:billId/payment',
      {
        schema: {
          tags: ['billing'],
          operationId: 'getBillPayment',
          summary: "How to pay one of the Active Church's Bills",
          description:
            "The payment instructions of the Bill's payable charge: the Pix copy-and-paste code and QR image, the boleto's line, PDF and last day, and the card page when the provider has one, with the Bill's total in centavos and the provider of that charge. Once the boleto's last day has passed (the Pix QR lasts as long), the charge is cancelled at the provider and replaced by one due today, with no fine or interest. A Pix Automático charge is Pix only: `boleto` is null and the charge is never replaced here. A Bill that isn't unpaid, or whose charge isn't created yet, is refused as `BILL_NOT_PAYABLE`. A Bill of another Church is not found. Only who may see the Church's bills: the Owner and Finance.",
          params: billPaymentParamsSchema,
          response: {
            200: billPaymentResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
            409: errorResponseSchema,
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
        const reader = this.billPaymentReader;
        if (!reader) throw new RefusalError({ code: 'BILL_NOT_PAYABLE' });
        const { billId } = request.params;
        const outcome = await reader.read({ churchId, billId });
        if (outcome.kind === 'not-found') {
          throw new RefusalError({ code: 'NOT_FOUND' });
        }
        if (outcome.kind === 'not-payable') {
          throw new RefusalError({ code: 'BILL_NOT_PAYABLE' });
        }
        const { provider, totalCentavos, instructions } = outcome;
        return reply.send({
          billId,
          provider,
          totalCentavos,
          ...instructions,
        });
      },
    );
    app.get(
      '/:billId/receipt',
      {
        schema: {
          tags: ['billing'],
          operationId: 'getBillReceipt',
          summary: "Open a paid Bill's payment receipt (comprovante)",
          description:
            "The link of the provider's receipt of the Bill's payment, asked of the provider for this answer. It is never stored, logged or cached (`Cache-Control: no-store`): open it at once and ask again next time. A Bill that isn't paid, whose provider has no receipt of it or can't be asked (billing is off), is refused as `BILL_RECEIPT_NOT_AVAILABLE`. A Bill of another Church is not found. Only who may see the Church's bills: the Owner and Finance.",
          params: billPaymentParamsSchema,
          response: {
            200: billReceiptResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
            409: errorResponseSchema,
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
        const reader = this.billPaymentReader;
        if (!reader) {
          throw new RefusalError({ code: 'BILL_RECEIPT_NOT_AVAILABLE' });
        }
        const { billId } = request.params;
        const outcome = await reader.openReceipt({ churchId, billId });
        if (outcome.kind === 'not-found') {
          throw new RefusalError({ code: 'NOT_FOUND' });
        }
        if (outcome.kind === 'not-available') {
          throw new RefusalError({ code: 'BILL_RECEIPT_NOT_AVAILABLE' });
        }
        const { receiptUrl } = outcome;
        return reply
          .header('Cache-Control', 'private, no-store')
          .send({ billId, receiptUrl });
      },
    );
  }
}
