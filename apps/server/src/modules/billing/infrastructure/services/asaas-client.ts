import type { z } from 'zod';
import {
  asaasCustomerListSchema,
  asaasCustomerSchema,
  asaasDeletedSchema,
  asaasErrorsSchema,
  asaasIdentificationFieldSchema,
  asaasInvoiceListSchema,
  asaasInvoiceSchema,
  asaasInvoiceWithPdfSchema,
  asaasNotificationListSchema,
  asaasNotificationSchema,
  asaasPaymentListSchema,
  asaasPaymentSchema,
  asaasPixAutomaticAuthorizationListSchema,
  asaasPixAutomaticAuthorizationSchema,
  asaasPixAutomaticInstructionListSchema,
  asaasPixAutomaticInstructionSchema,
  asaasPixQrCodeSchema,
  asaasPrefixedInvoiceListSchema,
  asaasWebhookSchema,
} from './asaas-client.schemas';
import type {
  AsaasApi,
  AsaasClientInput,
  AsaasConfirmedInput,
  AsaasCreateCustomerInput,
  AsaasCreateInvoiceInput,
  AsaasCreatePaymentInput,
  AsaasCreatePixAutomaticAuthorizationInput,
  AsaasCreateWebhookInput,
  AsaasCustomer,
  AsaasCustomerList,
  AsaasHttp,
  AsaasIdentificationField,
  AsaasIdInput,
  AsaasInvoice,
  AsaasInvoiceList,
  AsaasInvoiceWithPdf,
  AsaasListCustomersInput,
  AsaasListInvoicesInput,
  AsaasListNotificationsInput,
  AsaasListPaymentsInput,
  AsaasListPixAutomaticAuthorizationsInput,
  AsaasListPixAutomaticInstructionsInput,
  AsaasNotification,
  AsaasNotificationList,
  AsaasPayment,
  AsaasPaymentList,
  AsaasPixAutomaticAuthorization,
  AsaasPixAutomaticAuthorizationList,
  AsaasPixAutomaticInstruction,
  AsaasPixAutomaticInstructionList,
  AsaasPixQrCode,
  AsaasReplyTextInput,
  AsaasRequestInput,
  AsaasRetryPixAutomaticInstructionInput,
  AsaasUpdateCustomerInput,
  AsaasUpdateNotificationInput,
  AsaasUpdatePaymentInput,
  AsaasWebhook,
} from './asaas-client.types';
import { AsaasRequestError } from './asaas-request-error';

/**
 * The only Asaas address the code knows: the sandbox
 * (https://docs.asaas.com/docs/sandbox). Production arrives in a reviewed
 * change at the launch gate (spec #1551 section 5).
 */
export const ASAAS_SANDBOX_URL = 'https://api-sandbox.asaas.com/v3';

/** Mandatory for accounts created since 13/06/2024 (https://docs.asaas.com/docs/autenticação-1). */
export const ASAAS_USER_AGENT = 'church-billing';

const DEFAULT_TIMEOUT_MS = 20_000;

const platformHttp: AsaasHttp = (request) => fetch(request);

/**
 * Our own typed REST client for Asaas's v3 API, written from its published
 * documentation and proven on its sandbox (#1795; Pix Automático waits for
 * #1796). Every request carries the `access_token` header and a
 * User-Agent (https://docs.asaas.com/docs/autenticação-1). A 404 on a read
 * answers null; any other error status throws an `AsaasRequestError`.
 */
export class AsaasClient implements AsaasApi {
  private readonly apiKey: string;
  private readonly http: AsaasHttp;
  private readonly timeoutMs: number;

  constructor({
    apiKey,
    http = platformHttp,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  }: AsaasClientInput) {
    if (!apiKey) throw new Error('AsaasClient needs ASAAS_API_KEY.');
    this.apiKey = apiKey;
    this.http = http;
    this.timeoutMs = timeoutMs;
  }

  /** https://docs.asaas.com/reference/criar-novo-cliente */
  async createCustomer({
    body,
  }: AsaasCreateCustomerInput): Promise<AsaasCustomer> {
    return await this.send({
      method: 'POST',
      path: '/customers',
      body,
      schema: asaasCustomerSchema,
    });
  }

  /** https://docs.asaas.com/reference/recuperar-um-unico-cliente */
  async getCustomer({ id }: AsaasIdInput): Promise<AsaasCustomer | null> {
    return await this.read({
      method: 'GET',
      path: `/customers/${encodeURIComponent(id)}`,
      schema: asaasCustomerSchema,
    });
  }

  /**
   * https://docs.asaas.com/reference/listar-clientes. Asaas doesn't
   * deduplicate customers, so a retried create looks the Church's up first.
   */
  async listCustomers({
    externalReference,
    offset,
    limit,
  }: AsaasListCustomersInput): Promise<AsaasCustomerList> {
    return await this.send({
      method: 'GET',
      path: '/customers',
      query: { externalReference, offset, limit },
      schema: asaasCustomerListSchema,
    });
  }

  /** https://docs.asaas.com/reference/atualizar-cliente-existente */
  async updateCustomer({
    id,
    body,
  }: AsaasUpdateCustomerInput): Promise<AsaasCustomer> {
    return await this.send({
      method: 'PUT',
      path: `/customers/${encodeURIComponent(id)}`,
      body,
      schema: asaasCustomerSchema,
    });
  }

  /**
   * https://docs.asaas.com/reference/remover-cliente: also removes its charges
   * awaiting payment or overdue; a paid one is not refunded.
   */
  async deleteCustomer({ id }: AsaasIdInput): Promise<void> {
    const path = `/customers/${encodeURIComponent(id)}`;
    const reply = await this.read({
      method: 'DELETE',
      path,
      schema: asaasDeletedSchema,
    });
    if (reply) requireConfirmed({ reply, id, path });
  }

  /** https://docs.asaas.com/reference/recuperar-notificacoes-de-um-cliente */
  async listCustomerNotifications({
    customer,
    offset,
    limit,
  }: AsaasListNotificationsInput): Promise<AsaasNotificationList> {
    return await this.send({
      method: 'GET',
      path: `/customers/${encodeURIComponent(customer)}/notifications`,
      query: { offset, limit },
      schema: asaasNotificationListSchema,
    });
  }

  /** https://docs.asaas.com/reference/atualizar-notificacao-existente */
  async updateNotification({
    id,
    body,
  }: AsaasUpdateNotificationInput): Promise<AsaasNotification> {
    return await this.send({
      method: 'PUT',
      path: `/notifications/${encodeURIComponent(id)}`,
      body,
      schema: asaasNotificationSchema,
    });
  }

  /**
   * https://docs.asaas.com/reference/criar-nova-cobranca. Asaas takes no
   * idempotency header, so a retry must look the charge up first
   * (https://docs.asaas.com/docs/cobrança-duplicada-após-retry-sem-idempotência).
   */
  async createPayment({
    body,
  }: AsaasCreatePaymentInput): Promise<AsaasPayment> {
    return await this.send({
      method: 'POST',
      path: '/payments',
      body,
      schema: asaasPaymentSchema,
    });
  }

  /** https://docs.asaas.com/reference/recuperar-uma-unica-cobranca */
  async getPayment({ id }: AsaasIdInput): Promise<AsaasPayment | null> {
    return await this.read({
      method: 'GET',
      path: `/payments/${encodeURIComponent(id)}`,
      schema: asaasPaymentSchema,
    });
  }

  /** https://docs.asaas.com/reference/listar-cobrancas */
  async listPayments({
    externalReference,
    status,
    customer,
    billingType,
    offset,
    limit,
  }: AsaasListPaymentsInput): Promise<AsaasPaymentList> {
    return await this.send({
      method: 'GET',
      path: '/payments',
      query: {
        externalReference,
        status,
        customer,
        billingType,
        offset,
        limit,
      },
      schema: asaasPaymentListSchema,
    });
  }

  /** https://docs.asaas.com/reference/excluir-cobranca */
  async deletePayment({ id }: AsaasIdInput): Promise<void> {
    const path = `/payments/${encodeURIComponent(id)}`;
    const reply = await this.send({
      method: 'DELETE',
      path,
      schema: asaasDeletedSchema,
    });
    requireConfirmed({ reply, id, path });
  }

  /** https://docs.asaas.com/reference/obter-qr-code-para-pagamentos-via-pix */
  async getPixQrCode({ id }: AsaasIdInput): Promise<AsaasPixQrCode> {
    return await this.send({
      method: 'GET',
      path: `/payments/${encodeURIComponent(id)}/pixQrCode`,
      schema: asaasPixQrCodeSchema,
    });
  }

  /** https://docs.asaas.com/reference/obter-linha-digitavel-do-boleto */
  async getIdentificationField({
    id,
  }: AsaasIdInput): Promise<AsaasIdentificationField> {
    return await this.send({
      method: 'GET',
      path: `/payments/${encodeURIComponent(id)}/identificationField`,
      schema: asaasIdentificationFieldSchema,
    });
  }

  /** https://docs.asaas.com/reference/criar-novo-webhook */
  async createWebhook({
    body,
  }: AsaasCreateWebhookInput): Promise<AsaasWebhook> {
    return await this.send({
      method: 'POST',
      path: '/webhooks',
      body,
      schema: asaasWebhookSchema,
    });
  }

  /** https://docs.asaas.com/reference/atualizar-cobranca-existente */
  async updatePayment({
    id,
    body,
  }: AsaasUpdatePaymentInput): Promise<AsaasPayment> {
    return await this.send({
      method: 'PUT',
      path: `/payments/${encodeURIComponent(id)}`,
      body,
      schema: asaasPaymentSchema,
    });
  }

  /**
   * https://docs.asaas.com/reference/criar-uma-autorizacao-pix-automatico.
   * No idempotency header here either: a retry looks the authorization up
   * by its `contractId` first.
   */
  async createPixAutomaticAuthorization({
    body,
  }: AsaasCreatePixAutomaticAuthorizationInput): Promise<AsaasPixAutomaticAuthorization> {
    return await this.send({
      method: 'POST',
      path: '/pix/automatic/authorizations',
      body,
      schema: asaasPixAutomaticAuthorizationSchema,
    });
  }

  /** https://docs.asaas.com/reference/recuperar-uma-unica-autorizacao-pix-automatico */
  async getPixAutomaticAuthorization({
    id,
  }: AsaasIdInput): Promise<AsaasPixAutomaticAuthorization | null> {
    return await this.read({
      method: 'GET',
      path: `/pix/automatic/authorizations/${encodeURIComponent(id)}`,
      schema: asaasPixAutomaticAuthorizationSchema,
    });
  }

  /** https://docs.asaas.com/reference/listar-autorizacoes-pix-automatico */
  async listPixAutomaticAuthorizations({
    customerId,
    offset,
    limit,
  }: AsaasListPixAutomaticAuthorizationsInput): Promise<AsaasPixAutomaticAuthorizationList> {
    return await this.send({
      method: 'GET',
      path: '/pix/automatic/authorizations',
      query: { customerId, offset, limit },
      schema: asaasPixAutomaticAuthorizationListSchema,
    });
  }

  /** https://docs.asaas.com/reference/cancelar-uma-autorizacao-pix-automatico */
  async cancelPixAutomaticAuthorization({
    id,
  }: AsaasIdInput): Promise<AsaasPixAutomaticAuthorization> {
    const path = `/pix/automatic/authorizations/${encodeURIComponent(id)}`;
    const reply = await this.send({
      method: 'DELETE',
      path,
      schema: asaasPixAutomaticAuthorizationSchema,
    });
    requireConfirmed({ reply, id, path });
    return reply;
  }

  /** https://docs.asaas.com/reference/listar-instrucoes-de-pagamento-pix-automatico */
  async listPixAutomaticInstructions({
    paymentId,
    offset,
    limit,
  }: AsaasListPixAutomaticInstructionsInput): Promise<AsaasPixAutomaticInstructionList> {
    return await this.send({
      method: 'GET',
      path: '/pix/automatic/paymentInstructions',
      query: { paymentId, offset, limit },
      schema: asaasPixAutomaticInstructionListSchema,
    });
  }

  /** https://docs.asaas.com/reference/criar-retentativa-de-instrucao-de-pagamento-pix-automatico */
  async retryPixAutomaticInstruction({
    id,
    body,
  }: AsaasRetryPixAutomaticInstructionInput): Promise<AsaasPixAutomaticInstruction> {
    return await this.send({
      method: 'POST',
      path: `/pix/automatic/paymentInstructions/${encodeURIComponent(id)}/retries`,
      body,
      schema: asaasPixAutomaticInstructionSchema,
    });
  }

  /**
   * https://docs.asaas.com/reference/agendar-nota-fiscal. No idempotency
   * header here either: a retry looks the invoice up by its reference first.
   */
  async createInvoice({
    body,
  }: AsaasCreateInvoiceInput): Promise<AsaasInvoice> {
    return await this.send({
      method: 'POST',
      path: '/invoices',
      body,
      schema: asaasInvoiceSchema,
    });
  }

  /** https://docs.asaas.com/reference/recuperar-uma-nota-fiscal */
  async getInvoice({ id }: AsaasIdInput): Promise<AsaasInvoiceWithPdf | null> {
    return await this.read({
      method: 'GET',
      path: `/invoices/${encodeURIComponent(id)}`,
      schema: asaasInvoiceWithPdfSchema,
    });
  }

  /** https://docs.asaas.com/reference/listar-notas-fiscais */
  async listInvoices({
    externalReference,
    effectiveSince,
    referencePrefix,
    offset,
    limit,
  }: AsaasListInvoicesInput): Promise<AsaasInvoiceList> {
    return await this.send({
      method: 'GET',
      path: '/invoices',
      query: {
        externalReference,
        'effectiveDate[Ge]': effectiveSince,
        offset,
        limit,
      },
      schema:
        referencePrefix === undefined
          ? asaasInvoiceListSchema
          : asaasPrefixedInvoiceListSchema({ referencePrefix }),
    });
  }

  /**
   * https://docs.asaas.com/reference/cancelar-uma-nota-fiscal, with nothing in
   * the body: `cancelOnlyOnAsaas` would leave the invoice valid for the city.
   */
  async cancelInvoice({ id }: AsaasIdInput): Promise<AsaasInvoice> {
    return await this.send({
      method: 'POST',
      path: `/invoices/${encodeURIComponent(id)}/cancel`,
      body: {},
      schema: asaasInvoiceSchema,
    });
  }

  /** Null on a 404. */
  private async read<Schema extends z.ZodType>(
    input: AsaasRequestInput<Schema>,
  ): Promise<z.infer<Schema> | null> {
    try {
      return await this.send(input);
    } catch (error) {
      if (error instanceof AsaasRequestError && error.status === 404) {
        return null;
      }
      throw error;
    }
  }

  private async send<Schema extends z.ZodType>({
    method,
    path,
    query,
    body,
    schema,
  }: AsaasRequestInput<Schema>): Promise<z.infer<Schema>> {
    const url = new URL(`${ASAAS_SANDBOX_URL}${path}`);
    for (const [name, value] of Object.entries(query ?? {})) {
      if (value !== undefined) url.searchParams.set(name, String(value));
    }
    const headers = new Headers({
      accept: 'application/json',
      'user-agent': ASAAS_USER_AGENT,
    });
    // Asaas names its key header in snake_case.
    headers.set('access_token', this.apiKey);
    if (body !== undefined) headers.set('content-type', 'application/json');
    const response = await this.http(
      new Request(url.toString(), {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      }),
    );
    const text = await response.text();
    if (!response.ok) {
      throw new AsaasRequestError({
        method,
        path,
        status: response.status,
        codes: errorCodesOf({ text }),
      });
    }
    const parsed = schema.safeParse(parseJson({ text }));
    if (!parsed.success) {
      throw new Error(
        `Asaas answered ${method} ${path} in a shape the client does not read.`,
      );
    }
    return parsed.data;
  }
}

function parseJson({ text }: AsaasReplyTextInput): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** A removal counts only when Asaas confirms it, for the id we named. */
function requireConfirmed({ reply, id, path }: AsaasConfirmedInput): void {
  if (reply.deleted === false || reply.id !== id) {
    throw new Error(`Asaas did not confirm DELETE ${path}.`);
  }
}

function errorCodesOf({ text }: AsaasReplyTextInput): string[] {
  const parsed = asaasErrorsSchema.safeParse(parseJson({ text }));
  return parsed.success ? parsed.data.errors.map(({ code }) => code) : [];
}
