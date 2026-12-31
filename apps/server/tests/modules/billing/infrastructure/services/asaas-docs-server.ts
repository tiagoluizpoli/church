import { type CalendarDay, now, today } from '@lunalabs/time';
import { ASAAS_SANDBOX_URL } from '@/modules/billing/infrastructure/services/asaas-client';
import { AsaasDocsInvoices } from '@/tests/modules/billing/infrastructure/services/asaas-docs-invoices';
import { customerReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/customer.reply';
import { customerDeletedReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/customer-deleted.reply';
import type { DocReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/doc-reply';
import {
  badRequestReply,
  invalidActionReply,
  notFoundReply,
  removedCustomerReply,
  unauthorizedReply,
} from '@/tests/modules/billing/infrastructure/services/asaas-replies/errors.reply';
import { identificationFieldReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/identification-field.reply';
import { listReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/list.reply';
import {
  NOTIFICATIONS,
  notificationReply,
} from '@/tests/modules/billing/infrastructure/services/asaas-replies/notification.reply';
import {
  paymentReply,
  refundReply,
} from '@/tests/modules/billing/infrastructure/services/asaas-replies/payment.reply';
import { paymentDeletedReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/payment-deleted.reply';
import { pixAutomaticAuthorizationReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/pix-automatic-authorization.reply';
import { pixAutomaticInstructionReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/pix-automatic-instruction.reply';
import { pixAutomaticWebhookEventReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/pix-automatic-webhook-event.reply';
import { pixQrCodeReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/pix-qr-code.reply';
import { webhookReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/webhook.reply';
import { webhookEventReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/webhook-event.reply';

/** Not a real key: the simulated Asaas checks only that requests carry it. */
export const DOCS_API_KEY = 'docs-replies-api-key';
/** Not a real token: what the simulated Asaas posts its webhooks with. */
export const DOCS_WEBHOOK_TOKEN = 'docs-replies-webhook-token';

const PROVIDER_TIME_ZONE = 'America/Sao_Paulo';
/** A customer's address fields (https://docs.asaas.com/reference/criar-novo-cliente). */
const ADDRESS_FIELDS = [
  'address',
  'addressNumber',
  'complement',
  'province',
  'postalCode',
];
const PAYABLE = ['PENDING', 'OVERDUE'];
const LIVE_AUTHORIZATION = ['CREATED', 'ACTIVE'];
/** Banco Central's limit as Asaas states it: three retries. */
const MAX_RETRIES = 3;
const AUTHORIZATION_EVENTS: Record<string, string> = {
  ACTIVE: 'PIX_AUTOMATIC_RECURRING_AUTHORIZATION_ACTIVATED',
  CANCELLED: 'PIX_AUTOMATIC_RECURRING_AUTHORIZATION_CANCELLED',
  EXPIRED: 'PIX_AUTOMATIC_RECURRING_AUTHORIZATION_EXPIRED',
  REFUSED: 'PIX_AUTOMATIC_RECURRING_AUTHORIZATION_REFUSED',
};

/** A request as the simulated Asaas received it. */
export interface RecordedRequest {
  method: string;
  /** Below `/v3`. */
  path: string;
  query: Record<string, string>;
  headers: Record<string, string>;
  body: Record<string, unknown> | undefined;
  /** The notices on at that moment, by customer: what a charge would be scheduled with. */
  noticesOnAtRequest: Record<string, string[]>;
}

interface StoredCustomer {
  id: string;
  name: string;
  cpfCnpj: string;
  notificationDisabled: boolean;
  externalReference: string | null;
  deleted: boolean;
  /** As sent; Asaas keeps a field an update leaves out. */
  address: Record<string, string>;
}

interface StoredNotification {
  id: string;
  customer: string;
  event: string;
  scheduleOffset: number;
  enabled: boolean;
  /** Whether any channel is on; switching the notice off leaves it as it was. */
  channelOn: boolean;
}

interface StoredRefund {
  value: number;
  day: CalendarDay;
}

interface StoredPayment {
  id: string;
  customer: string;
  value: number;
  dueDate: string;
  externalReference: string | null;
  status: string;
  deleted: boolean;
  paymentDate: CalendarDay | null;
  daysAfterDueDateToRegistrationCancellation: number | null;
  refunds: StoredRefund[];
  billingType: string;
  /** The Pix Automático authorization it goes through, or whose first payment it is. */
  authorizationId: string | null;
}

interface StoredEvent {
  id: string;
  event: string;
  payment: string;
}

interface StoredAuthorization {
  id: string;
  customerId: string;
  contractId: string;
  startDate: string;
  status: string;
  /** The immediate QR code's payment: paying it activates the authorization. */
  firstPayment: string;
}

interface StoredInstruction {
  id: string;
  paymentId: string;
  status: string;
  dueDate: string;
  retryAttempt: number | null;
}

interface StoredAuthorizationEvent {
  id: string;
  event: string;
  authorization: string;
}

export interface AsaasDocsServerOptions {
  /** Asaas ignores `notificationDisabled` for this event's notice, which keeps a channel on. */
  noticeLeftOn?: string;
  /** The notice above won't switch off either: every update is ignored. */
  noticeStaysOn?: boolean;
}

/** The next request of this method and path answers this instead. */
export interface AsaasDocsFailure {
  method: string;
  path: RegExp;
  answer: DocReply | 'timeout';
}

export interface Served {
  reply: DocReply;
  body?: unknown;
}

/**
 * Asaas in memory, behaving as its sandbox did on 2026-12-24 (Pix Automático,
 * a part refunded and a lost chargeback: as its documentation describes). Every reply is one in
 * `asaas-replies/`, filled with the state this server keeps. No network: a request for any
 * address but the sandbox's fails the test.
 */
export class AsaasDocsServer {
  readonly requests: RecordedRequest[] = [];
  private readonly customers = new Map<string, StoredCustomer>();
  private readonly notifications = new Map<string, StoredNotification>();
  private readonly payments = new Map<string, StoredPayment>();
  private readonly events: StoredEvent[] = [];
  private readonly authorizations = new Map<string, StoredAuthorization>();
  private readonly instructions = new Map<string, StoredInstruction>();
  private readonly authorizationEvents: StoredAuthorizationEvent[] = [];
  private readonly failures: AsaasDocsFailure[] = [];
  /** The Service Invoices Asaas holds, and what the city answers. */
  readonly invoices = new AsaasDocsInvoices({
    nextId: () => this.nextId('inv_'),
    hasCustomer: (id) => this.customers.get(id)?.deleted === false,
    page: (url, items) => this.page(url, items),
  });
  private readonly options: AsaasDocsServerOptions;
  private sequence = 0;
  /** The next create of a charge is stored, then its reply never arrives. */
  private timeOutNextCreate = false;
  /** The same for the next create of a customer. */
  private timeOutNextCustomerCreate = false;
  private ignoresCustomerReference = false;

  constructor(options: AsaasDocsServerOptions = {}) {
    this.options = options;
  }

  /** What the client sends its requests through. */
  readonly http = async (request: Request): Promise<Response> => {
    if (!request.url.startsWith(`${ASAAS_SANDBOX_URL}/`)) {
      throw new Error(`No network in tests: ${request.method} ${request.url}`);
    }
    const url = new URL(request.url);
    const path = url.pathname.slice(new URL(ASAAS_SANDBOX_URL).pathname.length);
    const text = await request.text();
    const body = text
      ? (JSON.parse(text) as Record<string, unknown>)
      : undefined;
    const headers: Record<string, string> = {};
    request.headers.forEach((value, name) => {
      headers[name] = value;
    });
    this.requests.push({
      method: request.method,
      path,
      query: Object.fromEntries(url.searchParams),
      headers,
      body,
      noticesOnAtRequest: this.noticesOnByCustomer(),
    });
    if (headers.access_token !== DOCS_API_KEY || !headers['user-agent']) {
      return respond({ reply: unauthorizedReply });
    }
    const failing = this.failures.findIndex(
      (failure) => failure.method === request.method && failure.path.test(path),
    );
    const [failure] = failing < 0 ? [] : this.failures.splice(failing, 1);
    if (failure && failure.answer !== 'timeout') {
      return respond({ reply: failure.answer });
    }
    const served = failure
      ? 'timeout'
      : this.serve({ method: request.method, path, url, body });
    if (served === 'timeout') {
      throw new DOMException('The operation timed out.', 'TimeoutError');
    }
    return respond(served);
  };

  /** The next charge create is stored by Asaas, but the client times out. */
  timeOutTheNextCreate(): void {
    this.timeOutNextCreate = true;
  }

  /** The next customer create is stored by Asaas, but the client times out. */
  timeOutTheNextCustomerCreate(): void {
    this.timeOutNextCustomerCreate = true;
  }

  /** Every list of customers is answered as if it had no reference filter. */
  ignoreTheCustomerReferenceFilter(): void {
    this.ignoresCustomerReference = true;
  }

  /** One request fails before Asaas does anything with it. */
  failNext(failure: AsaasDocsFailure): void {
    this.failures.push(failure);
  }

  /** The address Asaas holds for a customer. */
  addressOf(customer: string): Record<string, string> | undefined {
    return this.customers.get(customer)?.address;
  }

  /** The customers Asaas holds for a Church, removed ones included. */
  customersOf(externalReference: string): string[] {
    return [...this.customers.values()]
      .filter((customer) => customer.externalReference === externalReference)
      .map(({ id }) => id);
  }

  enabledNotices(customer: string): string[] {
    return [...this.notifications.values()]
      .filter((notice) => notice.customer === customer && notice.enabled)
      .map(({ event }) => event);
  }

  chargesOf(reference: string): string[] {
    return [...this.payments.values()]
      .filter((payment) => payment.externalReference === reference)
      .map(({ id }) => id);
  }

  /**
   * The payer paid by Pix today: RECEIVED (Pix has no CONFIRMED step). The
   * type stays as created unless given: Asaas doesn't document it changing.
   */
  pay(chargeId: string, status = 'RECEIVED', billingType?: string): void {
    const payment = this.payment(chargeId);
    payment.billingType = billingType ?? payment.billingType;
    payment.status = status;
    payment.paymentDate = this.today();
    this.emit(
      payment,
      status === 'RECEIVED_IN_CASH' ? 'PAYMENT_RECEIVED' : `PAYMENT_${status}`,
    );
    for (const instruction of this.instructionsOf(chargeId)) {
      if (instruction.status === 'SCHEDULED') instruction.status = 'DONE';
    }
    const first = [...this.authorizations.values()].find(
      (authorization) =>
        authorization.firstPayment === chargeId &&
        authorization.status === 'CREATED',
    );
    if (first) this.moveAuthorization(first, 'ACTIVE');
  }

  /** The payer's bank scheduled the Pix Automático charge's latest attempt. */
  scheduleInstruction(chargeId: string): void {
    const latest = this.latestInstruction(chargeId);
    if (latest?.status !== 'AWAITING_REQUEST') {
      throw new Error(`Charge ${chargeId} has no instruction awaiting`);
    }
    latest.status = 'SCHEDULED';
  }

  /** The payer's bank refused the scheduled attempt. */
  refuseAttempt(chargeId: string): void {
    const latest = this.latestInstruction(chargeId);
    if (latest?.status !== 'SCHEDULED') {
      throw new Error(`Charge ${chargeId} has no attempt scheduled`);
    }
    latest.status = 'REFUSED';
  }

  /** The payer or their bank ended the authorization. */
  endAuthorization(authorizationId: string, status: string): void {
    const authorization = this.authorizations.get(authorizationId);
    if (!authorization || !LIVE_AUTHORIZATION.includes(authorization.status)) {
      throw new Error(`No live authorization ${authorizationId}`);
    }
    this.moveAuthorization(authorization, status);
  }

  /** The webhook Asaas posted for the authorization's latest event. */
  latestAuthorizationWebhook(authorizationId: string) {
    const event = this.authorizationEvents
      .filter(({ authorization }) => authorization === authorizationId)
      .at(-1);
    const authorization = this.authorizations.get(authorizationId);
    if (!event || !authorization) {
      throw new Error(`Asaas posted no event for ${authorizationId}`);
    }
    return {
      headers: { 'asaas-access-token': DOCS_WEBHOOK_TOKEN },
      body: {
        ...pixAutomaticWebhookEventReply.body,
        id: event.id,
        event: event.event,
        authorization: this.authorizationBody(authorization),
      },
    };
  }

  /** Money returned today; the whole of it unless a part is named. */
  refund(chargeId: string, value?: number): void {
    const payment = this.payment(chargeId);
    const refunded = payment.refunds.reduce(
      (sum, refund) => sum + refund.value,
      0,
    );
    const part = value ?? payment.value - refunded;
    payment.refunds.push({ value: part, day: this.today() });
    const whole = refunded + part >= payment.value;
    if (whole) payment.status = 'REFUNDED';
    this.emit(
      payment,
      whole ? 'PAYMENT_REFUNDED' : 'PAYMENT_PARTIALLY_REFUNDED',
    );
  }

  /** The payer asked their bank for the money back. */
  requestChargeback(chargeId: string): void {
    const payment = this.payment(chargeId);
    payment.status = 'CHARGEBACK_REQUESTED';
    this.emit(payment, 'PAYMENT_CHARGEBACK_REQUESTED');
  }

  /** Lost: Asaas reports the charge REFUNDED, with no refund of its own. */
  loseChargeback(chargeId: string): void {
    const payment = this.payment(chargeId);
    payment.status = 'REFUNDED';
    this.emit(payment, 'PAYMENT_REFUNDED');
  }

  /** The webhook Asaas posted for the charge's latest event. */
  latestWebhook(chargeId: string, token = DOCS_WEBHOOK_TOKEN) {
    const event = this.events
      .filter(({ payment }) => payment === chargeId)
      .at(-1);
    if (!event) throw new Error(`Asaas posted no event for ${chargeId}`);
    return {
      headers: { 'asaas-access-token': token },
      body: {
        ...webhookEventReply.body,
        id: event.id,
        event: event.event,
        payment: this.paymentBody(this.payment(chargeId)),
      },
    };
  }

  today(): CalendarDay {
    return today({ instant: now(), timeZone: PROVIDER_TIME_ZONE });
  }

  private serve({ method, path, url, body }: ServeInput): Served | 'timeout' {
    if (path.startsWith('/pix/automatic/')) {
      return this.servePixAutomatic({ method, path, url, body });
    }
    const [, collection, id, sub] = path.split('/');
    if (collection === 'customers') {
      if (method === 'POST' && !id) return this.createCustomer(body ?? {});
      if (method === 'GET' && !id) return this.listCustomers(url);
      const customer = id ? this.customers.get(id) : undefined;
      if (!customer) return { reply: notFoundReply };
      if (method === 'GET' && sub === 'notifications') {
        return this.page(
          url,
          [...this.notifications.values()]
            .filter((notice) => notice.customer === customer.id)
            .map((notice) => this.notificationBody(notice)),
        );
      }
      if (method === 'GET' && !sub) return this.customerReply(customer);
      if (method === 'PUT' && !sub)
        return this.updateCustomer(customer, body ?? {});
      if (method === 'DELETE' && !sub) return this.deleteCustomer(customer);
    }
    if (collection === 'notifications' && method === 'PUT' && id) {
      const notice = this.notifications.get(id);
      if (!notice) return { reply: notFoundReply };
      const stuck =
        this.options.noticeStaysOn &&
        notice.event === this.options.noticeLeftOn;
      if (typeof body?.enabled === 'boolean' && !stuck)
        notice.enabled = body.enabled;
      return { reply: notificationReply, body: this.notificationBody(notice) };
    }
    if (collection === 'payments') {
      if (method === 'POST' && !id) return this.createPayment(body ?? {});
      if (method === 'GET' && !id) return this.listPayments(url);
      const payment = id ? this.payments.get(id) : undefined;
      if (!payment) return { reply: notFoundReply };
      if (method === 'GET' && !sub)
        return { reply: paymentReply, body: this.paymentBody(payment) };
      if (method === 'PUT' && !sub) {
        if (typeof body?.externalReference === 'string') {
          payment.externalReference = body.externalReference;
        }
        return { reply: paymentReply, body: this.paymentBody(payment) };
      }
      if (method === 'DELETE' && !sub) {
        // Asaas removes a charge only while it waits for payment, and
        // answers a second removal as the first.
        if (!PAYABLE.includes(payment.status)) {
          return { reply: invalidActionReply };
        }
        if (!payment.deleted) {
          payment.deleted = true;
          this.emit(payment, 'PAYMENT_DELETED');
        }
        return {
          reply: paymentDeletedReply,
          body: { ...paymentDeletedReply.body, id: payment.id },
        };
      }
      if (method === 'GET' && sub === 'pixQrCode') {
        const payable = PAYABLE.includes(payment.status) && !payment.deleted;
        return { reply: payable ? pixQrCodeReply : invalidActionReply };
      }
      if (method === 'GET' && sub === 'identificationField') {
        // A PIX payment has no boleto, so no line either.
        if (payment.billingType === 'PIX') return { reply: invalidActionReply };
        return { reply: identificationFieldReply };
      }
    }
    if (collection === 'invoices') {
      return this.invoices.serve({ method, id, sub, url, body });
    }
    if (collection === 'webhooks' && method === 'POST' && !id) {
      return {
        reply: webhookReply,
        body: {
          ...webhookReply.body,
          url: body?.url,
          email: body?.email,
          sendType: body?.sendType,
          events: body?.events,
          hasAuthToken: typeof body?.authToken === 'string',
        },
      };
    }
    throw new Error(`The simulated Asaas has no ${method} ${path}`);
  }

  private servePixAutomatic({ method, path, url, body }: ServeInput): Served {
    const [, , , collection, id, sub] = path.split('/');
    if (collection === 'authorizations') {
      if (method === 'POST' && !id) return this.createAuthorization(body ?? {});
      if (method === 'GET' && !id) {
        const customerId = url.searchParams.get('customerId');
        return this.page(
          url,
          [...this.authorizations.values()]
            .filter((authorization) =>
              customerId === null
                ? true
                : authorization.customerId === customerId,
            )
            .map((authorization) => this.authorizationBody(authorization)),
        );
      }
      const authorization = id ? this.authorizations.get(id) : undefined;
      if (!authorization) return { reply: notFoundReply };
      if (method === 'GET') {
        return {
          reply: pixAutomaticAuthorizationReply,
          body: this.authorizationBody(authorization),
        };
      }
      if (method === 'DELETE') {
        if (!LIVE_AUTHORIZATION.includes(authorization.status)) {
          return { reply: badRequestReply };
        }
        this.moveAuthorization(authorization, 'CANCELLED');
        return {
          reply: pixAutomaticAuthorizationReply,
          body: this.authorizationBody(authorization),
        };
      }
    }
    if (collection === 'paymentInstructions') {
      if (method === 'GET' && !id) {
        const paymentId = url.searchParams.get('paymentId');
        return this.page(
          url,
          [...this.instructions.values()]
            .filter((instruction) =>
              paymentId === null ? true : instruction.paymentId === paymentId,
            )
            .map((instruction) => this.instructionBody(instruction)),
        );
      }
      const refused = id ? this.instructions.get(id) : undefined;
      if (method === 'POST' && sub === 'retries') {
        if (!refused) return { reply: notFoundReply };
        const attempt = refused.retryAttempt ?? 0;
        if (refused.status !== 'REFUSED' || attempt >= MAX_RETRIES) {
          return { reply: badRequestReply };
        }
        const retry: StoredInstruction = {
          id: this.nextId('ins_'),
          paymentId: refused.paymentId,
          status: 'SCHEDULED',
          dueDate: String(body?.dueDate),
          retryAttempt: attempt + 1,
        };
        this.instructions.set(retry.id, retry);
        return {
          reply: pixAutomaticInstructionReply,
          body: this.instructionBody(retry),
        };
      }
    }
    throw new Error(`The simulated Asaas has no ${method} ${path}`);
  }

  /** Its immediate QR code is a Pix payment of the customer's, with no reference. */
  private createAuthorization(body: Record<string, unknown>): Served {
    const customer =
      typeof body.customerId === 'string'
        ? this.customers.get(body.customerId)
        : undefined;
    const qrCode = body.immediateQrCode as Record<string, unknown> | undefined;
    if (!customer || customer.deleted || typeof body.contractId !== 'string') {
      return { reply: badRequestReply };
    }
    const id = this.nextId('aut_');
    const first = this.storePayment({
      customer: customer.id,
      value: Number(qrCode?.originalValue),
      dueDate: this.today(),
      externalReference: null,
      billingType: 'PIX',
      authorizationId: id,
      daysAfterDueDateToRegistrationCancellation: null,
    });
    const authorization: StoredAuthorization = {
      id,
      customerId: customer.id,
      contractId: body.contractId,
      startDate: String(body.startDate),
      status: 'CREATED',
      firstPayment: first.id,
    };
    this.authorizations.set(id, authorization);
    return {
      reply: pixAutomaticAuthorizationReply,
      body: this.authorizationBody(authorization),
    };
  }

  private createCustomer(body: Record<string, unknown>): Served | 'timeout' {
    if (typeof body.name !== 'string' || typeof body.cpfCnpj !== 'string') {
      return { reply: badRequestReply };
    }
    const customer: StoredCustomer = {
      id: this.nextId('cus_'),
      name: body.name,
      cpfCnpj: body.cpfCnpj,
      notificationDisabled: body.notificationDisabled === true,
      externalReference:
        typeof body.externalReference === 'string'
          ? body.externalReference
          : null,
      deleted: false,
      address: addressIn(body),
    };
    this.customers.set(customer.id, customer);
    for (const { event, scheduleOffset } of NOTIFICATIONS) {
      const notice: StoredNotification = {
        id: this.nextId('not_'),
        customer: customer.id,
        event,
        scheduleOffset,
        enabled: true,
        channelOn:
          !customer.notificationDisabled || event === this.options.noticeLeftOn,
      };
      this.notifications.set(notice.id, notice);
    }
    if (this.timeOutNextCustomerCreate) {
      this.timeOutNextCustomerCreate = false;
      return 'timeout';
    }
    return this.customerReply(customer);
  }

  /** Removed customers are left out, as Asaas's list does by default. */
  private listCustomers(url: URL): Served {
    const reference = this.ignoresCustomerReference
      ? null
      : url.searchParams.get('externalReference');
    return this.page(
      url,
      [...this.customers.values()]
        .filter((customer) => !customer.deleted)
        .filter(
          (customer) =>
            reference === null || customer.externalReference === reference,
        )
        .map((customer) => this.customerReply(customer).body),
    );
  }

  private updateCustomer(
    customer: StoredCustomer,
    body: Record<string, unknown>,
  ): Served {
    if (customer.deleted) return { reply: removedCustomerReply };
    if (typeof body.name === 'string') customer.name = body.name;
    if (typeof body.cpfCnpj === 'string') customer.cpfCnpj = body.cpfCnpj;
    if (typeof body.notificationDisabled === 'boolean') {
      customer.notificationDisabled = body.notificationDisabled;
    }
    if (typeof body.externalReference === 'string') {
      customer.externalReference = body.externalReference;
    }
    customer.address = { ...customer.address, ...addressIn(body) };
    return this.customerReply(customer);
  }

  /** Also removes its charges awaiting payment or overdue; paid ones stay. */
  private deleteCustomer(customer: StoredCustomer): Served {
    customer.deleted = true;
    for (const payment of this.payments.values()) {
      if (
        payment.customer === customer.id &&
        PAYABLE.includes(payment.status)
      ) {
        payment.deleted = true;
      }
    }
    return {
      reply: customerDeletedReply,
      body: { ...customerDeletedReply.body, id: customer.id },
    };
  }

  private createPayment(body: Record<string, unknown>): Served | 'timeout' {
    const customer =
      typeof body.customer === 'string'
        ? this.customers.get(body.customer)
        : undefined;
    if (!customer || customer.deleted) return { reply: badRequestReply };
    // A Pix Automático charge goes through an active authorization only,
    // and its payer's bank is asked to schedule it.
    const authorizationId =
      typeof body.pixAutomaticAuthorizationId === 'string'
        ? body.pixAutomaticAuthorizationId
        : null;
    if (authorizationId !== null) {
      const authorization = this.authorizations.get(authorizationId);
      if (authorization?.status !== 'ACTIVE') return { reply: badRequestReply };
    }
    const payment = this.storePayment({
      customer: customer.id,
      value: Number(body.value),
      dueDate: String(body.dueDate),
      externalReference:
        typeof body.externalReference === 'string'
          ? body.externalReference
          : null,
      billingType:
        typeof body.billingType === 'string' ? body.billingType : 'UNDEFINED',
      authorizationId,
      daysAfterDueDateToRegistrationCancellation:
        typeof body.daysAfterDueDateToRegistrationCancellation === 'number'
          ? body.daysAfterDueDateToRegistrationCancellation
          : null,
    });
    if (authorizationId !== null) {
      const instruction: StoredInstruction = {
        id: this.nextId('ins_'),
        paymentId: payment.id,
        status: 'AWAITING_REQUEST',
        dueDate: payment.dueDate,
        retryAttempt: null,
      };
      this.instructions.set(instruction.id, instruction);
    }
    if (this.timeOutNextCreate) {
      this.timeOutNextCreate = false;
      return 'timeout';
    }
    return { reply: paymentReply, body: this.paymentBody(payment) };
  }

  private storePayment(
    fields: Pick<
      StoredPayment,
      | 'customer'
      | 'value'
      | 'dueDate'
      | 'externalReference'
      | 'billingType'
      | 'authorizationId'
      | 'daysAfterDueDateToRegistrationCancellation'
    >,
  ): StoredPayment {
    const payment: StoredPayment = {
      ...fields,
      id: this.nextId('pay_'),
      status: 'PENDING',
      deleted: false,
      paymentDate: null,
      refunds: [],
    };
    this.payments.set(payment.id, payment);
    this.emit(payment, 'PAYMENT_CREATED');
    return payment;
  }

  /** Removed charges are left out, as Asaas's list does. */
  private listPayments(url: URL): Served {
    const reference = url.searchParams.get('externalReference');
    const status = url.searchParams.get('status');
    const customer = url.searchParams.get('customer');
    const billingType = url.searchParams.get('billingType');
    return this.page(
      url,
      [...this.payments.values()]
        .filter((payment) => !payment.deleted)
        .filter(
          (payment) =>
            reference === null || payment.externalReference === reference,
        )
        .filter((payment) => status === null || payment.status === status)
        .filter((payment) => customer === null || payment.customer === customer)
        .filter(
          (payment) =>
            billingType === null || payment.billingType === billingType,
        )
        .map((payment) => this.paymentBody(payment)),
    );
  }

  private page(url: URL, items: unknown[]): Served {
    const offset = Number(url.searchParams.get('offset') ?? 0);
    const limit = Number(url.searchParams.get('limit') ?? 10);
    return {
      reply: listReply,
      body: {
        ...listReply.body,
        totalCount: items.length,
        offset,
        limit,
        hasMore: offset + limit < items.length,
        data: items.slice(offset, offset + limit),
      },
    };
  }

  private customerReply(customer: StoredCustomer): Served {
    return {
      reply: customerReply,
      body: {
        ...customerReply.body,
        ...customer.address,
        id: customer.id,
        name: customer.name,
        cpfCnpj: customer.cpfCnpj,
        notificationDisabled: customer.notificationDisabled,
        externalReference: customer.externalReference,
        deleted: customer.deleted,
      },
    };
  }

  private notificationBody(notice: StoredNotification) {
    return {
      ...notificationReply.body,
      id: notice.id,
      customer: notice.customer,
      event: notice.event,
      scheduleOffset: notice.scheduleOffset,
      enabled: notice.enabled,
      emailEnabledForCustomer: notice.channelOn,
    };
  }

  private paymentBody(payment: StoredPayment) {
    const shortId = payment.id.slice('pay_'.length);
    return {
      ...paymentReply.body,
      id: payment.id,
      customer: payment.customer,
      billingType: payment.billingType,
      value: payment.value,
      dueDate: payment.dueDate,
      originalDueDate: payment.dueDate,
      status: payment.status,
      externalReference: payment.externalReference,
      deleted: payment.deleted,
      paymentDate: payment.paymentDate,
      clientPaymentDate: payment.paymentDate,
      // Asaas leaves the field out until then, and for a payment in cash.
      ...(payment.paymentDate !== null &&
        payment.status !== 'RECEIVED_IN_CASH' && {
          confirmedDate: payment.paymentDate,
        }),
      daysAfterDueDateToRegistrationCancellation:
        payment.daysAfterDueDateToRegistrationCancellation,
      invoiceUrl: `https://sandbox.asaas.com/i/${shortId}`,
      bankSlipUrl: `https://sandbox.asaas.com/b/pdf/${shortId}`,
      // https://docs.asaas.com/docs/webhook-para-cobrancas: a paid charge's.
      transactionReceiptUrl:
        payment.paymentDate === null
          ? null
          : `https://sandbox.asaas.com/comprovantes/${shortId}`,
      refunds:
        payment.refunds.length === 0
          ? null
          : payment.refunds.map((refund) => ({
              ...refundReply,
              value: refund.value,
              dateCreated: `${refund.day} 10:19:06`,
            })),
    };
  }

  private authorizationBody(authorization: StoredAuthorization) {
    return {
      ...pixAutomaticAuthorizationReply.body,
      id: authorization.id,
      status: authorization.status,
      contractId: authorization.contractId,
      customerId: authorization.customerId,
      startDate: authorization.startDate,
    };
  }

  private instructionBody(instruction: StoredInstruction) {
    return {
      ...pixAutomaticInstructionReply.body,
      id: instruction.id,
      status: instruction.status,
      dueDate: instruction.dueDate,
      paymentId: instruction.paymentId,
      retryAttempt: instruction.retryAttempt,
    };
  }

  private instructionsOf(chargeId: string): StoredInstruction[] {
    return [...this.instructions.values()].filter(
      (instruction) => instruction.paymentId === chargeId,
    );
  }

  private latestInstruction(chargeId: string): StoredInstruction | undefined {
    return this.instructionsOf(chargeId).at(-1);
  }

  /** An end also cancels the attempts still to come. */
  private moveAuthorization(
    authorization: StoredAuthorization,
    status: string,
  ): void {
    authorization.status = status;
    if (status !== 'ACTIVE') {
      for (const payment of this.payments.values()) {
        if (payment.authorizationId !== authorization.id) continue;
        for (const instruction of this.instructionsOf(payment.id)) {
          if (['AWAITING_REQUEST', 'SCHEDULED'].includes(instruction.status)) {
            instruction.status = 'CANCELLED';
          }
        }
      }
    }
    const event = AUTHORIZATION_EVENTS[status];
    if (event) {
      this.authorizationEvents.push({
        id: this.nextId('evt_'),
        event,
        authorization: authorization.id,
      });
    }
  }

  private payment(chargeId: string): StoredPayment {
    const payment = this.payments.get(chargeId);
    if (!payment)
      throw new Error(`The simulated Asaas has no charge ${chargeId}`);
    return payment;
  }

  private emit(payment: StoredPayment, event: string): void {
    this.events.push({ id: this.nextId('evt_'), event, payment: payment.id });
  }

  private noticesOnByCustomer(): Record<string, string[]> {
    const on: Record<string, string[]> = {};
    for (const customer of this.customers.keys()) {
      on[customer] = this.enabledNotices(customer);
    }
    return on;
  }

  private nextId(prefix: string): string {
    this.sequence += 1;
    return `${prefix}${String(this.sequence).padStart(12, '0')}`;
  }
}

interface ServeInput {
  method: string;
  path: string;
  url: URL;
  body: Record<string, unknown> | undefined;
}

function addressIn(body: Record<string, unknown>): Record<string, string> {
  const sent = ADDRESS_FIELDS.flatMap((field) => {
    const value = body[field];
    return typeof value === 'string' ? [[field, value]] : [];
  });
  return Object.fromEntries(sent);
}

function respond({ reply, body }: Served): Response {
  const answered = body ?? reply.body;
  return new Response(answered === null ? '' : JSON.stringify(answered), {
    status: reply.status,
    headers: { 'content-type': 'application/json' },
  });
}
