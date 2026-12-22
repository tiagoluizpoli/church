import { type CalendarDay, now, today } from '@lunalabs/time';
import { ASAAS_SANDBOX_URL } from '@/modules/billing/infrastructure/services/asaas-client';
import {
  BLANK_CONTACT,
  customerReply,
} from '@/tests/modules/billing/infrastructure/services/asaas-replies/customer.reply';
import { customerDeletedReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/customer-deleted.reply';
import type { DocReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/doc-reply';
import {
  badRequestReply,
  notFoundReply,
  unauthorizedReply,
} from '@/tests/modules/billing/infrastructure/services/asaas-replies/errors.reply';
import { identificationFieldReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/identification-field.reply';
import { listReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/list.reply';
import {
  NOTIFICATION_EVENTS,
  notificationReply,
} from '@/tests/modules/billing/infrastructure/services/asaas-replies/notification.reply';
import {
  paymentReply,
  refundExample,
} from '@/tests/modules/billing/infrastructure/services/asaas-replies/payment.reply';
import { paymentDeletedReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/payment-deleted.reply';
import { pixQrCodeReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/pix-qr-code.reply';
import { webhookReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/webhook.reply';
import { webhookEventReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/webhook-event.reply';

/** Not a real key: the simulated Asaas checks only that requests carry it. */
export const DOCS_API_KEY = 'docs-replies-api-key';
/** Not a real token: what the simulated Asaas posts its webhooks with. */
export const DOCS_WEBHOOK_TOKEN = 'docs-replies-webhook-token';

const PROVIDER_TIME_ZONE = 'America/Sao_Paulo';
const PAYABLE = ['PENDING', 'OVERDUE'];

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
}

interface StoredNotification {
  id: string;
  customer: string;
  event: string;
  enabled: boolean;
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
}

interface StoredEvent {
  id: string;
  event: string;
  payment: string;
}

export interface AsaasDocsServerOptions {
  /** Asaas ignores `notificationDisabled` for this event's notice, which stays on. */
  noticeLeftOn?: string;
  /** The notice above won't switch off either: every update is ignored. */
  noticeStaysOn?: boolean;
}

interface Served {
  reply: DocReply;
  body?: unknown;
}

/**
 * Asaas as its documentation describes it, in memory: every reply is one of
 * the documentation's examples (`asaas-replies/`, each naming its page),
 * filled with the state this server keeps. No network: a request for any
 * address but the sandbox's fails the test.
 */
export class AsaasDocsServer {
  readonly requests: RecordedRequest[] = [];
  private readonly customers = new Map<string, StoredCustomer>();
  private readonly notifications = new Map<string, StoredNotification>();
  private readonly payments = new Map<string, StoredPayment>();
  private readonly events: StoredEvent[] = [];
  private readonly options: AsaasDocsServerOptions;
  private sequence = 0;
  /** The next create of a charge is stored, then its reply never arrives. */
  private timeOutNextCreate = false;
  /** The same for the next create of a customer. */
  private timeOutNextCustomerCreate = false;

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
    const served = this.serve({ method: request.method, path, url, body });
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

  /** The payer paid by Pix today: RECEIVED (Pix has no CONFIRMED step). */
  pay(chargeId: string, status = 'RECEIVED'): void {
    const payment = this.payment(chargeId);
    payment.status = status;
    payment.paymentDate = this.today();
    this.emit(
      payment,
      status === 'RECEIVED_IN_CASH' ? 'PAYMENT_RECEIVED' : `PAYMENT_${status}`,
    );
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
      if (method === 'DELETE' && !sub) {
        // Asaas removes a charge only while it waits for payment.
        if (!PAYABLE.includes(payment.status) || payment.deleted) {
          return { reply: badRequestReply };
        }
        payment.deleted = true;
        this.emit(payment, 'PAYMENT_DELETED');
        return {
          reply: paymentDeletedReply,
          body: { ...paymentDeletedReply.body, id: payment.id },
        };
      }
      if (method === 'GET' && sub === 'pixQrCode')
        return { reply: pixQrCodeReply };
      if (method === 'GET' && sub === 'identificationField') {
        return { reply: identificationFieldReply };
      }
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
    };
    this.customers.set(customer.id, customer);
    for (const event of NOTIFICATION_EVENTS) {
      const notice: StoredNotification = {
        id: this.nextId('not_'),
        customer: customer.id,
        event,
        enabled:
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
    const reference = url.searchParams.get('externalReference');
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
    if (typeof body.name === 'string') customer.name = body.name;
    if (typeof body.cpfCnpj === 'string') customer.cpfCnpj = body.cpfCnpj;
    if (typeof body.notificationDisabled === 'boolean') {
      customer.notificationDisabled = body.notificationDisabled;
    }
    if (typeof body.externalReference === 'string') {
      customer.externalReference = body.externalReference;
    }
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
    const payment: StoredPayment = {
      id: this.nextId('pay_'),
      customer: customer.id,
      value: Number(body.value),
      dueDate: String(body.dueDate),
      externalReference:
        typeof body.externalReference === 'string'
          ? body.externalReference
          : null,
      status: 'PENDING',
      deleted: false,
      paymentDate: null,
      daysAfterDueDateToRegistrationCancellation:
        typeof body.daysAfterDueDateToRegistrationCancellation === 'number'
          ? body.daysAfterDueDateToRegistrationCancellation
          : null,
      refunds: [],
    };
    this.payments.set(payment.id, payment);
    this.emit(payment, 'PAYMENT_CREATED');
    if (this.timeOutNextCreate) {
      this.timeOutNextCreate = false;
      return 'timeout';
    }
    return { reply: paymentReply, body: this.paymentBody(payment) };
  }

  /** Removed charges are left out, as Asaas's list does. */
  private listPayments(url: URL): Served {
    const reference = url.searchParams.get('externalReference');
    const status = url.searchParams.get('status');
    return this.page(
      url,
      [...this.payments.values()]
        .filter((payment) => !payment.deleted)
        .filter(
          (payment) =>
            reference === null || payment.externalReference === reference,
        )
        .filter((payment) => status === null || payment.status === status)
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
        ...BLANK_CONTACT,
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
      enabled: notice.enabled,
    };
  }

  private paymentBody(payment: StoredPayment) {
    const shortId = payment.id.slice('pay_'.length);
    return {
      ...paymentReply.body,
      id: payment.id,
      customer: payment.customer,
      billingType: 'UNDEFINED',
      value: payment.value,
      dueDate: payment.dueDate,
      originalDueDate: payment.dueDate,
      status: payment.status,
      externalReference: payment.externalReference,
      deleted: payment.deleted,
      paymentDate: payment.paymentDate,
      clientPaymentDate: payment.paymentDate,
      daysAfterDueDateToRegistrationCancellation:
        payment.daysAfterDueDateToRegistrationCancellation,
      invoiceUrl: `https://sandbox.asaas.com/i/${shortId}`,
      bankSlipUrl: `https://sandbox.asaas.com/b/pdf/${shortId}`,
      refunds:
        payment.refunds.length === 0
          ? null
          : payment.refunds.map((refund) => ({
              ...refundExample,
              status: 'DONE',
              value: refund.value,
              dateCreated: `${refund.day} 10:19:06`,
              effectiveDate: `${refund.day} 10:19:06`,
            })),
    };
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

function respond({ reply, body }: Served): Response {
  return new Response(JSON.stringify(body ?? reply.body), {
    status: reply.status,
    headers: { 'content-type': 'application/json' },
  });
}
