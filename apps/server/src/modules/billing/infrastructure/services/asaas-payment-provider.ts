import { createHash, timingSafeEqual } from 'node:crypto';
import {
  addCalendarDays,
  type CalendarDay,
  compareCalendarDays,
  isCalendarDay,
  now,
  parseCalendarDay,
  today,
} from '@lunalabs/time';
import {
  asaasAuthorizationWebhookEventSchema,
  asaasInstructionWebhookEventSchema,
  asaasWebhookEventSchema,
} from './asaas-client.schemas';
import type {
  AsaasApi,
  AsaasCustomerBody,
  AsaasPaymentBody,
  AsaasPixAutomaticAuthorization,
  AsaasPixAutomaticInstruction,
} from './asaas-client.types';
import type {
  AsaasAuthorizationInput,
  AsaasAuthorizationReplyInput,
  AsaasContractInput,
  AsaasCursor,
  AsaasCursorInput,
  AsaasCustomerReferenceInput,
  AsaasDateInput,
  AsaasFirstPaymentInput,
  AsaasInstructionInput,
  AsaasLiveInput,
  AsaasMessageInput,
  AsaasPaymentInput,
  AsaasPaymentProviderInput,
  AsaasReferenceInput,
  AsaasRefundsInput,
  AsaasStatusesInput,
  AsaasTokenInput,
} from './asaas-payment-provider.types';
import { AsaasRequestError } from './asaas-request-error';
import type {
  AuthorizationInput,
  CancelChargeResult,
  ChangedChargesPage,
  ChargeInput,
  CreateAuthorizationInput,
  CreateChargeInput,
  CreatedAuthorization,
  DeleteCustomerInput,
  EnsureCustomerInput,
  EnsuredCustomer,
  FindChangedChargesInput,
  FindChurchCustomersInput,
  ParsedWebhook,
  ParseWebhookInput,
  PaymentInstructions,
  PaymentProvider,
  ProviderAuthorization,
  ProviderAuthorizationStatus,
  ProviderCharge,
  ProviderChargeState,
  ProviderChargeStatus,
  ProviderCustomerReference,
  ProviderInstruction,
  ProviderInstructionStatus,
  RequestRetryInput,
} from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import { PaymentProviderError } from '@/modules/billing/domain/errors/payment-provider-error';

/**
 * PROVISIONAL (open decision N1): the smallest charge Asaas takes. Asaas
 * doesn't document it; R$ 5,00 is the figure the fake also answers. Ticket 11
 * (#1795) measures it on the sandbox.
 */
export const ASAAS_MINIMUM_CHARGE_CENTS = 500;

/**
 * PROVISIONAL (open decision Q10): the boleto's validity after the due day,
 * `daysAfterDueDateToRegistrationCancellation`
 * (https://docs.asaas.com/reference/criar-nova-cobranca), set to the Pix QR's
 * 12 months. Asaas doesn't document its maximum; ticket 11 (#1795) measures it.
 */
export const ASAAS_BOLETO_VALIDITY_DAYS = 365;

/** Asaas's largest page (https://docs.asaas.com/reference/listar-cobrancas). */
const LARGEST_PAGE = 100;

/**
 * How each Asaas charge status reads (https://docs.asaas.com/docs/webhook-para-cobrancas,
 * https://docs.asaas.com/reference/recuperar-uma-unica-cobranca). Paid is
 * CONFIRMED (card, boleto), RECEIVED (Pix has no CONFIRMED step) or
 * RECEIVED_IN_CASH. A refund still on its way leaves the charge paid. A lost
 * chargeback Asaas reports as REFUNDED, so it reads refunded.
 */
const PAYABLE = [
  'PENDING',
  'OVERDUE',
  'AWAITING_RISK_ANALYSIS',
  'DUNNING_REQUESTED',
];
const PAID = [
  'CONFIRMED',
  'RECEIVED',
  'RECEIVED_IN_CASH',
  'DUNNING_RECEIVED',
  'REFUND_REQUESTED',
  'REFUND_IN_PROGRESS',
];
const REFUNDED = ['REFUNDED'];
const CHARGEBACK = [
  'CHARGEBACK_REQUESTED',
  'CHARGEBACK_DISPUTE',
  'AWAITING_CHARGEBACK_REVERSAL',
];

/** The Asaas statuses `findChangedCharges` walks for each of ours, one list call each. */
const LISTED_STATUSES: Record<ProviderChargeStatus, string[]> = {
  payable: PAYABLE,
  paid: PAID,
  // A part refunded leaves the charge in a paid status, so refunded walks
  // those too and no partial refund is missed.
  // shortcut: reads every paid charge on each run, narrow it when the list passes a few thousand
  refunded: [...REFUNDED, ...PAID],
  'chargeback-requested': CHARGEBACK,
  // Asaas reports a lost chargeback as REFUNDED: listed under refunded.
  'chargeback-lost': [],
  // Asaas's list leaves removed charges out; a cancel is learnt by reading the charge.
  cancelled: [],
};

/** A refund whose money has gone (https://docs.asaas.com/reference/recuperar-uma-unica-cobranca). */
const REFUND_DONE = 'DONE';

const WEBHOOK_TOKEN_HEADER = 'asaas-access-token';

/**
 * PROVISIONAL: how long the first payment's QR code can be paid, Asaas's
 * `immediateQrCode.expirationSeconds`
 * (https://docs.asaas.com/reference/criar-uma-autorizacao-pix-automatico).
 * Asaas documents no default or maximum; a day lets Finance pay it later the
 * same day. Ticket 12 (#1796) measures it on the sandbox.
 */
export const ASAAS_PIX_AUTOMATIC_QR_SECONDS = 24 * 60 * 60;

/** Asaas's longest `contractId` (https://docs.asaas.com/reference/criar-uma-autorizacao-pix-automatico). */
const MAX_CONTRACT_ID_LENGTH = 35;

/**
 * Banco Central's retry rule as Asaas states it
 * (https://docs.asaas.com/reference/criar-retentativa-de-instrucao-de-pagamento-pix-automatico):
 * at most three, within seven days after the original due day.
 */
const MAX_RETRIES = 3;
const RETRY_WINDOW_DAYS = 7;

/** Asaas's calendar: due and paid days are São Paulo days. */
const ASAAS_TIME_ZONE = 'America/Sao_Paulo';

/** https://docs.asaas.com/reference/recuperar-uma-unica-autorizacao-pix-automatico (`status`). */
const AUTHORIZATION_STATUSES: Record<string, ProviderAuthorizationStatus> = {
  CREATED: 'pending',
  ACTIVE: 'active',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
  REFUSED: 'refused',
};

/** https://docs.asaas.com/reference/recuperar-uma-unica-instrucao-de-pagamento-pix-automatico (`status`). */
const INSTRUCTION_STATUSES: Record<string, ProviderInstructionStatus> = {
  AWAITING_REQUEST: 'awaiting',
  SCHEDULED: 'scheduled',
  REFUSED: 'refused',
  CANCELLED: 'cancelled',
  DONE: 'done',
};

const CURSOR = /^(\d+)\.(\d+)$/;

/**
 * The payment seam over Asaas (spec #1551 section 5), through our own REST
 * client. It sends a payer's name and document only, switches every notice
 * off before a charge exists, and never creates a second charge for a Bill
 * while one is live. Its Pix Automático side (section 8) is written from
 * Asaas's pages and unproven on the sandbox until ticket 12 (#1796).
 */
export class AsaasPaymentProvider implements PaymentProvider {
  readonly provider = 'asaas' as const;
  private readonly client: AsaasApi;
  private readonly webhookTokenDigest: Buffer;

  constructor({ client, webhookToken }: AsaasPaymentProviderInput) {
    if (!webhookToken) {
      throw new Error('AsaasPaymentProvider needs ASAAS_WEBHOOK_TOKEN.');
    }
    this.client = client;
    this.webhookTokenDigest = digestOf({ token: webhookToken });
  }

  /**
   * `notificationDisabled: true` on create and update
   * (https://docs.asaas.com/reference/criar-novo-cliente), then every notice
   * still on is switched off (https://docs.asaas.com/reference/atualizar-notificacao-existente)
   * and read back. Notices are scheduled when a charge is created, so this
   * runs before any charge exists.
   */
  async ensureCustomer({
    churchId,
    customer,
    payer,
  }: EnsureCustomerInput): Promise<EnsuredCustomer> {
    const body: AsaasCustomerBody = {
      name: payer.name,
      cpfCnpj: payer.document,
      notificationDisabled: true,
      externalReference: churchId,
    };
    let reference: string;
    if (customer === null) {
      // Asaas doesn't deduplicate customers, so a create whose reply was lost
      // is found by the Church's id before another is made
      // (https://docs.asaas.com/reference/criar-novo-cliente).
      const [existing] = await this.findChurchCustomers({ churchId });
      reference = existing ?? (await this.client.createCustomer({ body })).id;
      if (existing) await this.client.updateCustomer({ id: existing, body });
    } else {
      await this.requireCustomer({ customer });
      await this.client.updateCustomer({ id: customer, body });
      reference = customer;
    }
    for (const id of await this.enabledNoticeIds({ customer: reference })) {
      await this.client.updateNotification({ id, body: { enabled: false } });
    }
    const stillOn = await this.enabledNoticeIds({ customer: reference });
    if (stillOn.length > 0) {
      throw new PaymentProviderError({
        refusal: 'notices-still-on',
        message: `Customer ${reference} still has ${stillOn.length} notice(s) on.`,
      });
    }
    return { customer: reference, noticesCheckedAt: now() };
  }

  /**
   * Asaas takes no idempotency key, so the Bill's live charge is looked up by
   * `externalReference` first; only when there is none is one created
   * (https://docs.asaas.com/docs/cobrança-duplicada-após-retry-sem-idempotência).
   */
  async createCharge({
    customer,
    reference,
    amountCents,
    dueDay,
    authorizationId,
  }: CreateChargeInput): Promise<ProviderCharge> {
    if (amountCents < ASAAS_MINIMUM_CHARGE_CENTS) {
      throw new PaymentProviderError({
        refusal: 'below-minimum',
        message: `Charge for ${reference} is below the minimum of ${ASAAS_MINIMUM_CHARGE_CENTS} cents.`,
      });
    }
    await this.requireCustomer({ customer });
    if (authorizationId !== undefined) {
      await this.requireActiveAuthorization({ authorizationId, customer });
    }
    const live = await this.liveChargeOf({ reference });
    if (live) return live;
    const common = {
      customer,
      value: amountCents / 100,
      dueDate: dueDay,
      externalReference: reference,
    };
    // A Pix Automático charge is Pix only, through the active authorization
    // (https://docs.asaas.com/docs/pix-automatico-implementacao).
    const body: AsaasPaymentBody =
      authorizationId === undefined
        ? {
            ...common,
            billingType: 'UNDEFINED',
            daysAfterDueDateToRegistrationCancellation:
              ASAAS_BOLETO_VALIDITY_DAYS,
          }
        : {
            ...common,
            billingType: 'PIX',
            pixAutomaticAuthorizationId: authorizationId,
          };
    const created = await this.client.createPayment({ body });
    return chargeOf({ payment: created });
  }

  async getCharge({ chargeId }: ChargeInput): Promise<ProviderCharge | null> {
    const payment = await this.client.getPayment({ id: chargeId });
    return payment ? chargeOf({ payment }) : null;
  }

  /**
   * Removes a payable charge (https://docs.asaas.com/reference/excluir-cobranca).
   * Asaas refuses to remove one paid in between, so a refusal is read again.
   */
  async cancelCharge({ chargeId }: ChargeInput): Promise<CancelChargeResult> {
    const charge = await this.requireCharge({ chargeId });
    if (charge.state.status === 'payable') {
      try {
        await this.client.deletePayment({ id: chargeId });
        return { outcome: 'cancelled' };
      } catch (error) {
        if (!(error instanceof AsaasRequestError) || error.status !== 400) {
          throw error;
        }
      }
    }
    const current =
      charge.state.status === 'payable'
        ? await this.requireCharge({ chargeId })
        : charge;
    const { state } = current;
    if (state.status === 'cancelled') return { outcome: 'cancelled' };
    if (state.status === 'payable') {
      throw new PaymentProviderError({
        refusal: 'wrong-state',
        message: `Asaas refused to cancel charge ${chargeId}, still payable.`,
      });
    }
    return { outcome: 'already-paid', paidOn: state.paidOn };
  }

  /**
   * Pix copy-and-paste and QR (https://docs.asaas.com/reference/obter-qr-code-para-pagamentos-via-pix),
   * the boleto's line (https://docs.asaas.com/reference/obter-linha-digitavel-do-boleto)
   * and PDF, and Asaas's invoice page, where a card is paid: card data never
   * passes through our server (https://docs.asaas.com/docs/pci-dss-1).
   */
  async getPaymentInstructions({
    chargeId,
  }: ChargeInput): Promise<PaymentInstructions> {
    const payment = await this.client.getPayment({ id: chargeId });
    if (!payment) throw unknownCharge({ chargeId });
    const { state, dueDay } = chargeOf({ payment });
    if (state.status !== 'payable') {
      throw new PaymentProviderError({
        refusal: 'not-payable',
        message: `Charge ${chargeId} is ${state.status}.`,
      });
    }
    const pix = await this.client.getPixQrCode({ id: chargeId });
    // A PIX payment (Pix Automático's) has no boleto: Asaas refuses its line.
    const boleto =
      payment.billingType === 'PIX'
        ? null
        : await this.client.getIdentificationField({ id: chargeId });
    return {
      pix: { copyPaste: pix.payload, qrImagePngBase64: pix.encodedImage },
      boleto: boleto && {
        line: boleto.identificationField,
        pdfUrl: payment.bankSlipUrl ?? null,
        validUntil: addCalendarDays({
          day: dueDay,
          days:
            payment.daysAfterDueDateToRegistrationCancellation ??
            ASAAS_BOLETO_VALIDITY_DAYS,
        }),
      },
      cardPageUrl: payment.invoiceUrl ?? null,
    };
  }

  /**
   * Asaas's list filters by created, due or paid day, never by the day a
   * charge changed (https://docs.asaas.com/reference/listar-cobrancas), and a
   * refund or chargeback comes long after either. So no day narrows the list
   * and `changedSince` is met by listing every charge in the asked states:
   * one Asaas status per call, walked in order, a page at a time. Paging is
   * by offset with no overlap: a charge changing status during a run can be
   * missed until the next daily run.
   */
  async findChangedCharges({
    statuses,
    cursor,
    limit,
  }: FindChangedChargesInput): Promise<ChangedChargesPage> {
    if (!Number.isInteger(limit) || limit < 1 || limit > LARGEST_PAGE) {
      throw invalidRequest({
        message: `A page holds 1 to ${LARGEST_PAGE} charges, not ${limit}.`,
      });
    }
    if (statuses.length === 0 || statuses.includes('cancelled')) {
      throw invalidRequest({
        message:
          'Changed charges are listed in at least one state, never cancelled: Asaas lists no removed charge.',
      });
    }
    const walk = walkOf({ statuses });
    if (walk.length === 0) return { charges: [], nextCursor: null };
    const { statusIndex, offset } =
      cursor === null
        ? { statusIndex: 0, offset: 0 }
        : parseCursor({ cursor, walkLength: walk.length });
    const page = await this.client.listPayments({
      status: walk[statusIndex],
      offset,
      limit,
    });
    const charges = page.data
      .filter(({ deleted }) => deleted !== true)
      .map((payment) => chargeOf({ payment }))
      .filter(({ state }) => statuses.includes(state.status));
    const nextCursor = page.hasMore
      ? `${statusIndex}.${offset + limit}`
      : statusIndex + 1 < walk.length
        ? `${statusIndex + 1}.0`
        : null;
    return { charges, nextCursor };
  }

  /**
   * https://docs.asaas.com/reference/remover-cliente: also removes its charges
   * awaiting payment or overdue, and "não representa estorno". A customer
   * already removed is left as it is, so a retried clean-up does no harm.
   */
  async deleteCustomer({ customer }: DeleteCustomerInput): Promise<void> {
    const found = await this.client.getCustomer({ id: customer });
    if (!found || found.deleted === true) return;
    await this.client.deleteCustomer({ id: customer });
  }

  /**
   * The `asaas-access-token` header, compared in constant time
   * (https://docs.asaas.com/docs/receba-eventos-do-asaas-no-seu-endpoint-de-webhook),
   * then the event id, its type and the charge
   * (https://docs.asaas.com/docs/webhook-para-cobrancas). The payload itself
   * is never kept.
   */
  async parseWebhook({
    headers,
    body,
  }: ParseWebhookInput): Promise<ParsedWebhook> {
    const token = headers[WEBHOOK_TOKEN_HEADER];
    if (typeof token !== 'string' || !this.isOurToken({ token })) {
      return { outcome: 'refused', reason: 'unauthentic' };
    }
    // An authorization's event and an instruction's event, then a charge's
    // (https://docs.asaas.com/docs/eventos-para-pix-autom%C3%A1tico).
    const authorizationEvent =
      asaasAuthorizationWebhookEventSchema.safeParse(body);
    if (authorizationEvent.success) {
      const { id, event: type, authorization } = authorizationEvent.data;
      return {
        outcome: 'hint',
        hint: {
          eventId: id,
          type,
          target: { kind: 'authorization', authorizationId: authorization.id },
        },
      };
    }
    const instructionEvent = asaasInstructionWebhookEventSchema.safeParse(body);
    if (instructionEvent.success) {
      const { id, event: type, paymentInstruction } = instructionEvent.data;
      return {
        outcome: 'hint',
        hint: {
          // PROVISIONAL: see asaasInstructionWebhookEventSchema.
          eventId:
            id ?? `${paymentInstruction.id}:${paymentInstruction.status}`,
          type,
          target: { kind: 'charge', chargeId: paymentInstruction.paymentId },
        },
      };
    }
    const event = asaasWebhookEventSchema.safeParse(body);
    if (!event.success) return { outcome: 'refused', reason: 'malformed' };
    const { id, event: type, payment } = event.data;
    return {
      outcome: 'hint',
      hint: {
        eventId: id,
        type,
        target: { kind: 'charge', chargeId: payment.id },
      },
    };
  }

  minimumChargeCents(): number {
    return ASAAS_MINIMUM_CHARGE_CENTS;
  }

  /**
   * https://docs.asaas.com/reference/criar-uma-autorizacao-pix-automatico:
   * monthly, `MANUAL` charge creation, no fixed value,
   * `ALLOW_THREE_IN_SEVEN_DAYS`, and an immediate QR code of the Bill's total.
   * Asaas takes no idempotency key, so the customer's live authorization of
   * the same `contractId` is looked up first.
   */
  async createAuthorization({
    customer,
    contractId,
    reference,
    amountCents,
    startDay,
  }: CreateAuthorizationInput): Promise<CreatedAuthorization> {
    if (amountCents < ASAAS_MINIMUM_CHARGE_CENTS) {
      throw new PaymentProviderError({
        refusal: 'below-minimum',
        message: `Authorization for ${reference} is below the minimum of ${ASAAS_MINIMUM_CHARGE_CENTS} cents.`,
      });
    }
    const validRequest =
      contractId.length > 0 &&
      contractId.length <= MAX_CONTRACT_ID_LENGTH &&
      compareCalendarDays({ left: startDay, right: asaasToday() }) > 0;
    if (!validRequest) {
      throw invalidRequest({
        message: `An authorization needs a contract id of 1 to ${MAX_CONTRACT_ID_LENGTH} characters and a start day after today.`,
      });
    }
    await this.requireCustomer({ customer });
    let authorization = await this.liveAuthorizationOf({
      customer,
      contractId,
    });
    if (!authorization) {
      const live = await this.liveChargeOf({ reference });
      if (live) {
        throw new PaymentProviderError({
          refusal: 'wrong-state',
          message: `Reference ${reference} has live charge ${live.chargeId}.`,
        });
      }
      authorization = await this.client.createPixAutomaticAuthorization({
        body: {
          frequency: 'MONTHLY',
          contractId,
          startDate: startDay,
          customerId: customer,
          paymentCreationMode: 'MANUAL',
          retryPolicy: 'ALLOW_THREE_IN_SEVEN_DAYS',
          immediateQrCode: {
            expirationSeconds: ASAAS_PIX_AUTOMATIC_QR_SECONDS,
            originalValue: amountCents / 100,
          },
        },
      });
    }
    const { payload, encodedImage } = authorization;
    if (!payload || !encodedImage) {
      throw new Error(
        `Asaas answered authorization ${authorization.id} with no QR code.`,
      );
    }
    const firstCharge = await this.firstPaymentOf({
      customer,
      reference,
      amountCents,
    });
    return {
      authorization: authorizationOf({ authorization }),
      firstCharge,
      pix: { copyPaste: payload, qrImagePngBase64: encodedImage },
    };
  }

  async getAuthorization({
    authorizationId,
  }: AuthorizationInput): Promise<ProviderAuthorization | null> {
    const authorization = await this.client.getPixAutomaticAuthorization({
      id: authorizationId,
    });
    return authorization ? authorizationOf({ authorization }) : null;
  }

  /**
   * https://docs.asaas.com/reference/cancelar-uma-autorizacao-pix-automatico.
   * One already ended is left as it is; a refusal is read again, as an
   * authorization may end on its own in between.
   */
  async cancelAuthorization({
    authorizationId,
  }: AuthorizationInput): Promise<void> {
    const found = await this.getAuthorization({ authorizationId });
    if (!found) throw unknownAuthorization({ authorizationId });
    if (!isLiveAuthorization({ status: found.status })) return;
    try {
      await this.client.cancelPixAutomaticAuthorization({
        id: authorizationId,
      });
      return;
    } catch (error) {
      if (!(error instanceof AsaasRequestError) || error.status !== 400) {
        throw error;
      }
    }
    const current = await this.getAuthorization({ authorizationId });
    if (current && !isLiveAuthorization({ status: current.status })) return;
    throw new PaymentProviderError({
      refusal: 'wrong-state',
      message: `Asaas refused to cancel authorization ${authorizationId}, still ${current?.status ?? 'unknown'}.`,
    });
  }

  /** The charge's instruction of the latest attempt (https://docs.asaas.com/reference/listar-instrucoes-de-pagamento-pix-automatico). */
  async getInstruction({
    chargeId,
  }: ChargeInput): Promise<ProviderInstruction | null> {
    const latest = await this.latestInstructionOf({ chargeId });
    return latest ? instructionOf({ instruction: latest }) : null;
  }

  /**
   * https://docs.asaas.com/reference/criar-retentativa-de-instrucao-de-pagamento-pix-automatico.
   * Asaas's rules are checked first, so its refusal (`invalid_action`) is
   * left for what it alone knows.
   */
  async requestRetry({ chargeId, day }: RequestRetryInput): Promise<void> {
    const charge = await this.requireCharge({ chargeId });
    const lastDay = addCalendarDays({
      day: charge.dueDay,
      days: RETRY_WINDOW_DAYS,
    });
    const validDay =
      compareCalendarDays({ left: day, right: asaasToday() }) > 0 &&
      compareCalendarDays({ left: day, right: lastDay }) <= 0;
    if (!validDay) {
      throw invalidRequest({
        message: `Charge ${chargeId} may be retried after today and by ${lastDay}, not on ${day}.`,
      });
    }
    const latest = await this.latestInstructionOf({ chargeId });
    const attempt = latest?.retryAttempt ?? 0;
    if (latest?.status !== 'REFUSED' || attempt >= MAX_RETRIES) {
      throw new PaymentProviderError({
        refusal: 'wrong-state',
        message: `Charge ${chargeId} can't be retried: attempt ${attempt}, instruction ${latest?.status ?? 'none'}.`,
      });
    }
    try {
      await this.client.retryPixAutomaticInstruction({
        id: latest.id,
        body: { dueDate: day },
      });
    } catch (error) {
      if (error instanceof AsaasRequestError && error.status === 400) {
        throw invalidRequest({
          message: `Asaas refused a retry of charge ${chargeId} on ${day}.`,
        });
      }
      throw error;
    }
  }

  /** Both sides hashed first, so the comparison takes the same time whatever the length. */
  private isOurToken({ token }: AsaasTokenInput): boolean {
    return timingSafeEqual(digestOf({ token }), this.webhookTokenDigest);
  }

  /** The Church's customers not removed, looked up by its id (https://docs.asaas.com/reference/listar-clientes). */
  async findChurchCustomers({
    churchId,
  }: FindChurchCustomersInput): Promise<ProviderCustomerReference[]> {
    const found: ProviderCustomerReference[] = [];
    for (let offset = 0; ; offset += LARGEST_PAGE) {
      const page = await this.client.listCustomers({
        externalReference: churchId,
        offset,
        limit: LARGEST_PAGE,
      });
      for (const { id, deleted } of page.data) {
        if (deleted !== true) found.push(id);
      }
      if (!page.hasMore) return found;
    }
  }

  private async requireCustomer({
    customer,
  }: AsaasCustomerReferenceInput): Promise<void> {
    const found = await this.client.getCustomer({ id: customer });
    if (!found || found.deleted === true) {
      throw new PaymentProviderError({
        refusal: 'unknown-customer',
        message: `Asaas has no customer ${customer}.`,
      });
    }
  }

  private async requireCharge({
    chargeId,
  }: ChargeInput): Promise<ProviderCharge> {
    const charge = await this.getCharge({ chargeId });
    if (!charge) throw unknownCharge({ chargeId });
    return charge;
  }

  /** The notices of a customer still on, every page read. */
  private async enabledNoticeIds({
    customer,
  }: AsaasCustomerReferenceInput): Promise<string[]> {
    const enabled: string[] = [];
    for (let offset = 0; ; offset += LARGEST_PAGE) {
      const page = await this.client.listCustomerNotifications({
        customer,
        offset,
        limit: LARGEST_PAGE,
      });
      for (const notice of page.data) {
        if (notice.enabled && notice.deleted !== true) enabled.push(notice.id);
      }
      if (!page.hasMore) return enabled;
    }
  }

  /** The customer's authorization of `contractId` still created or active. */
  private async liveAuthorizationOf({
    customer,
    contractId,
  }: AsaasContractInput): Promise<AsaasPixAutomaticAuthorization | null> {
    for (let offset = 0; ; offset += LARGEST_PAGE) {
      const page = await this.client.listPixAutomaticAuthorizations({
        customerId: customer,
        offset,
        limit: LARGEST_PAGE,
      });
      const live = page.data.find(
        (authorization) =>
          authorization.contractId === contractId &&
          isLiveAuthorization({
            status: authorizationOf({ authorization }).status,
          }),
      );
      if (live) return live;
      if (!page.hasMore) return null;
    }
  }

  private async requireActiveAuthorization({
    authorizationId,
    customer,
  }: AsaasAuthorizationInput): Promise<void> {
    const found = await this.getAuthorization({ authorizationId });
    if (!found || found.customer !== customer) {
      throw unknownAuthorization({ authorizationId });
    }
    if (found.status !== 'active') {
      throw new PaymentProviderError({
        refusal: 'wrong-state',
        message: `Authorization ${authorizationId} is ${found.status}.`,
      });
    }
  }

  /**
   * PROVISIONAL: the immediate QR code's payment. Asaas's reply names no
   * payment, and its list filters by no authorization
   * (https://docs.asaas.com/reference/listar-cobrancas), so it is the
   * customer's pending Pix charge of the amount with no reference yet, and
   * the Bill's id is written on it
   * (https://docs.asaas.com/reference/atualizar-cobranca-existente). A retry
   * finds it by that reference. Ticket 12 (#1796) checks this on the sandbox.
   */
  private async firstPaymentOf({
    customer,
    reference,
    amountCents,
  }: AsaasFirstPaymentInput): Promise<ProviderCharge> {
    const tagged = await this.liveChargeOf({ reference });
    if (tagged) return tagged;
    for (let offset = 0; ; offset += LARGEST_PAGE) {
      const page = await this.client.listPayments({
        customer,
        billingType: 'PIX',
        status: 'PENDING',
        offset,
        limit: LARGEST_PAGE,
      });
      const untagged = page.data.find(
        (payment) =>
          payment.deleted !== true &&
          !payment.externalReference &&
          Math.round(payment.value * 100) === amountCents,
      );
      if (untagged) {
        const updated = await this.client.updatePayment({
          id: untagged.id,
          body: { externalReference: reference },
        });
        return chargeOf({ payment: updated });
      }
      if (!page.hasMore) {
        throw new Error(
          `Asaas shows no first payment of ${amountCents} cents for customer ${customer}.`,
        );
      }
    }
  }

  /** The instruction with the highest retry attempt; the first has none. */
  private async latestInstructionOf({
    chargeId,
  }: ChargeInput): Promise<AsaasPixAutomaticInstruction | null> {
    let latest: AsaasPixAutomaticInstruction | null = null;
    for (let offset = 0; ; offset += LARGEST_PAGE) {
      const page = await this.client.listPixAutomaticInstructions({
        paymentId: chargeId,
        offset,
        limit: LARGEST_PAGE,
      });
      for (const instruction of page.data) {
        if (
          latest === null ||
          (instruction.retryAttempt ?? 0) > (latest.retryAttempt ?? 0)
        ) {
          latest = instruction;
        }
      }
      if (!page.hasMore) return latest;
    }
  }

  /** The Bill's charge that is payable, paid, refunded in part or with a chargeback requested. */
  private async liveChargeOf({
    reference,
  }: AsaasReferenceInput): Promise<ProviderCharge | null> {
    for (let offset = 0; ; offset += LARGEST_PAGE) {
      const page = await this.client.listPayments({
        externalReference: reference,
        offset,
        limit: LARGEST_PAGE,
      });
      const live = page.data
        .filter(({ deleted }) => deleted !== true)
        .map((payment) => chargeOf({ payment }))
        .find(({ state }) => isLive({ state }));
      if (live) return live;
      if (!page.hasMore) return null;
    }
  }
}

function asaasToday(): CalendarDay {
  return today({ instant: now(), timeZone: ASAAS_TIME_ZONE });
}

function isLiveAuthorization({
  status,
}: Pick<ProviderAuthorization, 'status'>): boolean {
  return status === 'pending' || status === 'active';
}

function authorizationOf({
  authorization,
}: AsaasAuthorizationReplyInput): ProviderAuthorization {
  const status = AUTHORIZATION_STATUSES[authorization.status];
  if (!status) {
    throw new Error(
      `Asaas authorization ${authorization.id} has a status the adapter does not read: ${authorization.status}.`,
    );
  }
  return {
    authorizationId: authorization.id,
    customer: authorization.customerId,
    contractId: authorization.contractId,
    status,
  };
}

function instructionOf({
  instruction,
}: AsaasInstructionInput): ProviderInstruction {
  const status = INSTRUCTION_STATUSES[instruction.status];
  if (!status) {
    throw new Error(
      `Asaas instruction ${instruction.id} has a status the adapter does not read: ${instruction.status}.`,
    );
  }
  return {
    status,
    attempt: instruction.retryAttempt ?? 0,
    settlesOn: dayOf({ value: instruction.dueDate }),
  };
}

function unknownAuthorization({
  authorizationId,
}: AuthorizationInput): PaymentProviderError {
  return new PaymentProviderError({
    refusal: 'unknown-authorization',
    message: `Asaas has no authorization ${authorizationId}.`,
  });
}

function isLive({ state }: AsaasLiveInput): boolean {
  if (state.status === 'refunded') return !state.whole;
  return (
    state.status === 'payable' ||
    state.status === 'paid' ||
    state.status === 'chargeback-requested'
  );
}

function chargeOf({ payment }: AsaasPaymentInput): ProviderCharge {
  return {
    chargeId: payment.id,
    customer: payment.customer,
    reference: payment.externalReference ?? '',
    amountCents: Math.round(payment.value * 100),
    dueDay: dayOf({ value: payment.dueDate }),
    state: stateOf({ payment }),
  };
}

function stateOf({ payment }: AsaasPaymentInput): ProviderChargeState {
  const { status } = payment;
  if (payment.deleted === true) return { status: 'cancelled' };
  if (PAYABLE.includes(status)) return { status: 'payable' };
  if (![...PAID, ...REFUNDED, ...CHARGEBACK].includes(status)) {
    throw new Error(
      `Asaas charge ${payment.id} has a status the adapter does not read: ${status}.`,
    );
  }
  const paidOn = paidOnOf({ payment });
  const amountCents = Math.round(payment.value * 100);
  const refunds = (payment.refunds ?? []).filter(
    (refund) => refund.status === REFUND_DONE,
  );
  const refundedCents = refunds.reduce(
    (sum, refund) => sum + Math.round(refund.value * 100),
    0,
  );
  if (REFUNDED.includes(status)) {
    return {
      status: 'refunded',
      paidOn,
      // A lost chargeback carries no finished refund: Asaas names no day.
      refundedOn: lastRefundDayOf({ refunds }),
      refundedCents: amountCents,
      whole: true,
    };
  }
  if (CHARGEBACK.includes(status)) {
    return { status: 'chargeback-requested', paidOn };
  }
  // Paid: a part refunded leaves Asaas's status as it was, with the refund listed.
  const refundedOn = lastRefundDayOf({ refunds });
  if (refundedCents > 0 && refundedOn !== null) {
    return {
      status: 'refunded',
      paidOn,
      refundedOn,
      refundedCents,
      whole: refundedCents >= amountCents,
    };
  }
  return { status: 'paid', paidOn };
}

/** The day the payer paid: the client's payment day, else Asaas's settlement or confirmation. */
function paidOnOf({ payment }: AsaasPaymentInput): CalendarDay {
  const value =
    payment.clientPaymentDate ?? payment.paymentDate ?? payment.confirmedDate;
  if (!value) {
    throw new Error(
      `Asaas charge ${payment.id} is ${payment.status} with no payment day.`,
    );
  }
  return dayOf({ value });
}

function lastRefundDayOf({ refunds }: AsaasRefundsInput): CalendarDay | null {
  const days = refunds
    .map((refund) =>
      dayOf({ value: refund.effectiveDate ?? refund.dateCreated }),
    )
    .sort();
  return days.at(-1) ?? null;
}

function dayOf({ value }: AsaasDateInput): CalendarDay {
  const day = value.slice(0, 10);
  if (!isCalendarDay({ value: day })) {
    throw new Error(`Asaas wrote a day the adapter does not read: "${value}".`);
  }
  return parseCalendarDay({ value: day });
}

function walkOf({ statuses }: AsaasStatusesInput): string[] {
  return [...new Set(statuses.flatMap((status) => LISTED_STATUSES[status]))];
}

function parseCursor({ cursor, walkLength }: AsaasCursorInput): AsaasCursor {
  const match = CURSOR.exec(cursor);
  const statusIndex = Number(match?.[1]);
  const offset = Number(match?.[2]);
  if (!match || statusIndex >= walkLength) {
    throw invalidRequest({
      message: `The adapter never answered the cursor "${cursor}".`,
    });
  }
  return { statusIndex, offset };
}

function digestOf({ token }: AsaasTokenInput): Buffer {
  return createHash('sha256').update(token).digest();
}

function unknownCharge({ chargeId }: ChargeInput): PaymentProviderError {
  return new PaymentProviderError({
    refusal: 'unknown-charge',
    message: `Asaas has no charge ${chargeId}.`,
  });
}

function invalidRequest({ message }: AsaasMessageInput): PaymentProviderError {
  return new PaymentProviderError({ refusal: 'invalid-request', message });
}
