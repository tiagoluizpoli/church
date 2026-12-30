import { randomUUID } from 'node:crypto';
import {
  fakeProviderAuthorization,
  fakeProviderCharge,
  fakeProviderCustomer,
  fakeProviderEvent,
} from '@church/db';
import {
  addCalendarDays,
  addCalendarMonths,
  type CalendarDay,
  calendarDayBounds,
  compareCalendarDays,
  firstOfMonth,
  fromDate,
  fromDateColumn,
  isInstant,
  now,
  parseInstant,
  toDate,
  toDateColumn,
  today,
} from '@lunalabs/time';
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  or,
} from 'drizzle-orm';
import { z } from 'zod';
import type {
  ConfirmChargeInput,
  CustomerNoticesInput,
  FakeAuthorizationEvent,
  FakeAuthorizationEventType,
  FakePaymentEvent,
  FakePaymentEventType,
  FakePaymentProvider,
  FindChargeOfMonthInput,
  LoseChargebackInput,
  RefundChargeInput,
} from '../../domain/contracts/infrastructure/fake-payment-provider';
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
  FindLiveChargeInput,
  ParsedWebhook,
  ParseWebhookInput,
  PaymentInstructions,
  PixInstructions,
  ProviderAuthorization,
  ProviderCharge,
  ProviderChargeState,
  ProviderCustomerReference,
  ProviderInstruction,
  RequestRetryInput,
} from '../../domain/contracts/infrastructure/payment-provider';
import { PaymentProviderError } from '../../domain/errors/payment-provider-error';
import { fakeDocumentUrl } from './fake-document';
import type {
  DbFakePaymentProviderInput,
  FakeAmountInput,
  FakeAuthorizationRow,
  FakeAuthorizationRowInput,
  FakeAuthorizationTransitionInput,
  FakeChargeRow,
  FakeChargeRowInput,
  FakeCursor,
  FakeCursorInput,
  FakeIdInput,
  FakeInstructionTransitionInput,
  FakeTransitionInput,
} from './fake-payment-provider.types';

/** The provider's calendar: paid and refunded days are its days. */
const PROVIDER_TIME_ZONE = 'America/Sao_Paulo';

/** A new customer starts with every notice on, as at Asaas. */
const NEW_CUSTOMER_NOTICES = ['email', 'sms', 'whatsapp', 'voice'];

/** Asaas's largest list page. */
const MAX_PAGE_SIZE = 100;

/** A 1×1 transparent PNG: the fake has no real Pix QR code. */
const FAKE_QR_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

/** Every charge's card page: under .invalid (RFC 6761), so it never resolves. */
const FAKE_CARD_PAGE_BASE_URL = 'https://payments.fake.invalid/charges/';

const UUID = z.uuid();

/** Asaas's longest `contractId`. */
const MAX_CONTRACT_ID_LENGTH = 35;

/** Banco Central's limits on a Pix Automático retry: three, within 7 days. */
const MAX_RETRIES = 3;
const RETRY_WINDOW_DAYS = 7;

/** An authorization a second create answers, and one a cancel ends. */
const LIVE_AUTHORIZATION_STATUSES = ['created', 'active'] as const;

const WEBHOOK_BODY = z.object({ eventId: z.uuid() });

/** `<changedAt ISO>_<charge id>`: the last charge of the page before. */
const CURSOR =
  /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)_([0-9a-f-]{36})$/;

/**
 * A live charge answers a second create with its reference: payable, paid,
 * refunded in part or with a chargeback requested. The same predicate as the
 * partial unique index `fake_provider_charge_live_reference_idx`.
 */
const LIVE_CHARGE = or(
  inArray(fakeProviderCharge.status, [
    'payable',
    'paid',
    'chargeback-requested',
  ]),
  and(
    eq(fakeProviderCharge.status, 'refunded'),
    lt(fakeProviderCharge.refundedCents, fakeProviderCharge.amountCents),
  ),
);

function cursorOf({ row }: FakeChargeRowInput): string {
  return `${fromDate({ date: row.changedAt })}_${row.id}`;
}

/** The cursor's position, or null for a cursor the fake never answered. */
function parseCursor({ cursor }: FakeCursorInput): FakeCursor | null {
  const match = CURSOR.exec(cursor);
  const [, at, id] = match ?? [];
  if (!at || !id || !isId({ value: id }) || !isInstant({ value: at })) {
    return null;
  }
  return { changedAt: toDate({ instant: parseInstant({ value: at }) }), id };
}

function isId({ value }: FakeIdInput): boolean {
  return UUID.safeParse(value).success;
}

function providerToday(): CalendarDay {
  return today({ instant: now(), timeZone: PROVIDER_TIME_ZONE });
}

function paidOnOf({ row }: FakeChargeRowInput): CalendarDay {
  if (!row.paidOn) {
    throw new Error(`Fake charge ${row.id} is ${row.status} with no paid day.`);
  }
  return fromDateColumn({ date: row.paidOn });
}

function stateOf({ row }: FakeChargeRowInput): ProviderChargeState {
  switch (row.status) {
    case 'payable':
      return { status: 'payable' };
    case 'cancelled':
      return { status: 'cancelled' };
    case 'paid':
      return { status: 'paid', paidOn: paidOnOf({ row }) };
    case 'chargeback-requested':
      return { status: 'chargeback-requested', paidOn: paidOnOf({ row }) };
    case 'chargeback-lost': {
      if (!row.chargebackLostOn) {
        throw new Error(`Fake charge ${row.id} lost a chargeback on no day.`);
      }
      return {
        status: 'chargeback-lost',
        paidOn: paidOnOf({ row }),
        lostOn: fromDateColumn({ date: row.chargebackLostOn }),
      };
    }
    case 'refunded': {
      const { refundedCents, amountCents } = row;
      return {
        status: 'refunded',
        paidOn: paidOnOf({ row }),
        // The fake always writes the day; a row without one reads as "the provider doesn't say".
        refundedOn: row.refundedOn
          ? fromDateColumn({ date: row.refundedOn })
          : null,
        refundedCents,
        whole: refundedCents === amountCents,
      };
    }
  }
}

function authorizationOf({
  row,
}: FakeAuthorizationRowInput): ProviderAuthorization {
  const { id, customerId, contractId } = row;
  const status = row.status === 'created' ? 'pending' : row.status;
  return { authorizationId: id, customer: customerId, contractId, status };
}

function authorizationPixOf({
  row,
}: FakeAuthorizationRowInput): PixInstructions {
  return {
    copyPaste: `FAKE-PIX-AUTOMATICO-${row.id}`,
    qrImagePngBase64: FAKE_QR_PNG_BASE64,
  };
}

function unknownAuthorization({ value }: FakeIdInput): PaymentProviderError {
  return new PaymentProviderError({
    refusal: 'unknown-authorization',
    message: `Unknown authorization ${value}.`,
  });
}

function amountText({ cents }: FakeAmountInput): string {
  return `R$ ${(cents / 100).toFixed(2)}`;
}

function chargeOf({ row }: FakeChargeRowInput): ProviderCharge {
  const { id, customerId, reference, amountCents, dueDay } = row;
  const state = stateOf({ row });
  const isPaid = state.status !== 'payable' && state.status !== 'cancelled';
  return {
    chargeId: id,
    customer: customerId,
    reference,
    amountCents,
    dueDay: fromDateColumn({ date: dueDay }),
    state,
    // shortcut: the fake's payer always pays by Pix, keep a column when a test needs another
    paidWith: isPaid ? 'pix' : null,
    receiptUrl: isPaid
      ? fakeDocumentUrl({
          lines: [
            'COMPROVANTE DE TESTE',
            `Pago em: ${paidOnOf({ row })}`,
            `Valor: ${amountText({ cents: amountCents })}`,
            `Fatura: ${reference}`,
          ],
        })
      : null,
  };
}

/**
 * The fake payment provider (spec #1551 section 5), kept in its own tables.
 * It behaves as the contract suite says every provider does, and it can be
 * told what the payer or the bank did. It makes no network call.
 */
export class DbFakePaymentProvider implements FakePaymentProvider {
  readonly provider = 'fake' as const;
  private readonly db: DbFakePaymentProviderInput['db'];
  private readonly minimumCents: number;
  private readonly boletoValidityDays: number;

  constructor({ db, policy }: DbFakePaymentProviderInput) {
    const { minimumChargeCents, boletoValidityDays } = policy;
    this.db = db;
    this.minimumCents = minimumChargeCents;
    this.boletoValidityDays = boletoValidityDays;
  }

  minimumChargeCents(): number {
    return this.minimumCents;
  }

  async ensureCustomer({
    churchId,
    customer,
    payer,
  }: EnsureCustomerInput): Promise<EnsuredCustomer> {
    if (payer.name.trim() === '' || payer.document.trim() === '') {
      throw new PaymentProviderError({
        refusal: 'invalid-request',
        message: 'A customer needs a name and a document.',
      });
    }
    let id = customer;
    if (id === null) {
      // The provider creates a customer with its notices on.
      const [created] = await this.db
        .insert(fakeProviderCustomer)
        .values({ churchId, enabledNotices: NEW_CUSTOMER_NOTICES })
        .returning({ id: fakeProviderCustomer.id });
      id = created?.id ?? null;
    }
    if (id === null || !(await this.isLiveCustomer({ customer: id }))) {
      throw new PaymentProviderError({
        refusal: 'unknown-customer',
        message: `Unknown customer ${customer}.`,
      });
    }
    await this.db
      .update(fakeProviderCustomer)
      .set({ enabledNotices: [] })
      .where(eq(fakeProviderCustomer.id, id));
    const stillOn = await this.listEnabledNotices({ customer: id });
    if (stillOn.length > 0) {
      throw new PaymentProviderError({
        refusal: 'notices-still-on',
        message: `Customer ${id} still has notices on: ${stillOn.join(', ')}.`,
      });
    }
    return { customer: id, noticesCheckedAt: now() };
  }

  async createCharge({
    customer,
    reference,
    amountCents,
    dueDay,
    authorizationId,
  }: CreateChargeInput): Promise<ProviderCharge> {
    if (!Number.isInteger(amountCents) || amountCents < this.minimumCents) {
      throw new PaymentProviderError({
        refusal: 'below-minimum',
        message: `A charge of ${amountCents} cents is below the minimum of ${this.minimumCents}.`,
      });
    }
    if (!(await this.isLiveCustomer({ customer }))) {
      throw new PaymentProviderError({
        refusal: 'unknown-customer',
        message: `Unknown customer ${customer}.`,
      });
    }
    if (authorizationId !== undefined) {
      await this.requireActiveAuthorization({ authorizationId, customer });
    }
    const boletoValidUntil = addCalendarDays({
      day: dueDay,
      days: this.boletoValidityDays,
    });
    // The partial unique index on a live reference makes a retry a no-op.
    await this.db
      .insert(fakeProviderCharge)
      .values({
        customerId: customer,
        reference,
        amountCents,
        dueDay: toDateColumn({ day: dueDay }),
        boletoValidUntil: toDateColumn({ day: boletoValidUntil }),
        status: 'payable',
        changedAt: toDate({ instant: now() }),
        ...(authorizationId === undefined
          ? {}
          : {
              authorizationId,
              instructionStatus: 'awaiting' as const,
              instructionDueDay: toDateColumn({ day: dueDay }),
            }),
      })
      .onConflictDoNothing();
    const live = await this.findLiveCharge({ reference });
    if (!live) {
      throw new Error(`Fake charge for ${reference} was not written.`);
    }
    return live;
  }

  async findLiveCharge({
    reference,
  }: FindLiveChargeInput): Promise<ProviderCharge | null> {
    // list-order: at most one live charge per reference (the partial unique index)
    const [row] = await this.db
      .select()
      .from(fakeProviderCharge)
      .where(and(eq(fakeProviderCharge.reference, reference), LIVE_CHARGE));
    return row ? chargeOf({ row }) : null;
  }

  async getCharge({ chargeId }: ChargeInput): Promise<ProviderCharge | null> {
    const row = await this.findRow({ chargeId });
    return row ? chargeOf({ row }) : null;
  }

  async cancelCharge({ chargeId }: ChargeInput): Promise<CancelChargeResult> {
    const row = await this.requireRow({ chargeId });
    if (row.status === 'payable') {
      // A Pix Automático charge's instruction is cancelled with it.
      const instruction =
        row.authorizationId === null
          ? {}
          : { instructionStatus: 'cancelled' as const };
      const cancelled = await this.tryTransition({
        chargeId,
        from: ['payable'],
        set: { status: 'cancelled', ...instruction },
        type: 'cancelled',
      });
      if (cancelled) return { outcome: 'cancelled' };
    }
    // Paid in between, or already settled: read it again.
    const current = await this.requireRow({ chargeId });
    if (current.status === 'cancelled') return { outcome: 'cancelled' };
    return { outcome: 'already-paid', paidOn: paidOnOf({ row: current }) };
  }

  async getPaymentInstructions({
    chargeId,
  }: ChargeInput): Promise<PaymentInstructions> {
    const row = await this.requireRow({ chargeId });
    if (row.status !== 'payable') {
      throw new PaymentProviderError({
        refusal: 'not-payable',
        message: `Charge ${chargeId} is ${row.status}.`,
      });
    }
    return {
      pix: {
        copyPaste: `FAKE-PIX-${row.id}`,
        qrImagePngBase64: FAKE_QR_PNG_BASE64,
      },
      boleto: (await this.isPixOnly({ row }))
        ? null
        : {
            line: `FAKE-BOLETO-${row.id}`,
            pdfUrl: fakeDocumentUrl({
              lines: [
                'BOLETO DE TESTE - NAO PAGAR',
                `Valor: ${amountText({ cents: row.amountCents })}`,
                `Codigo: FAKE-BOLETO-${row.id}`,
              ],
            }),
            validUntil: fromDateColumn({ date: row.boletoValidUntil }),
          },
      cardPageUrl: `${FAKE_CARD_PAGE_BASE_URL}${row.id}`,
    };
  }

  async findChangedCharges({
    statuses,
    changedSince,
    cursor,
    limit,
  }: FindChangedChargesInput): Promise<ChangedChargesPage> {
    const after = cursor === null ? null : parseCursor({ cursor });
    const validPage =
      statuses.length > 0 &&
      (cursor === null || after !== null) &&
      Number.isInteger(limit) &&
      limit >= 1 &&
      limit <= MAX_PAGE_SIZE;
    if (!validPage) {
      throw new PaymentProviderError({
        refusal: 'invalid-request',
        message:
          'A page needs states, a cursor it answered or none, and 1 to 100 charges.',
      });
    }
    // Keyset on (changedAt, id): a charge that changes again moves to a later
    // page and is listed again, and none is skipped.
    const afterCursor = after
      ? or(
          gt(fakeProviderCharge.changedAt, after.changedAt),
          and(
            eq(fakeProviderCharge.changedAt, after.changedAt),
            gt(fakeProviderCharge.id, after.id),
          ),
        )
      : undefined;
    const { start } = calendarDayBounds({
      day: changedSince,
      timeZone: PROVIDER_TIME_ZONE,
    });
    const rows = await this.db
      .select()
      .from(fakeProviderCharge)
      .where(
        and(
          inArray(fakeProviderCharge.status, statuses),
          gte(fakeProviderCharge.changedAt, toDate({ instant: start })),
          afterCursor,
        ),
      )
      .orderBy(asc(fakeProviderCharge.changedAt), asc(fakeProviderCharge.id))
      .limit(limit + 1);
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      charges: page.map((row) => chargeOf({ row })),
      nextCursor: rows.length > limit && last ? cursorOf({ row: last }) : null,
    };
  }

  async deleteCustomer({ customer }: DeleteCustomerInput): Promise<void> {
    if (!isId({ value: customer })) {
      throw new PaymentProviderError({
        refusal: 'unknown-customer',
        message: `Unknown customer ${customer}.`,
      });
    }
    // list-order: a lookup by primary key
    const [row] = await this.db
      .select({ deletedAt: fakeProviderCustomer.deletedAt })
      .from(fakeProviderCustomer)
      .where(eq(fakeProviderCustomer.id, customer));
    if (!row) {
      throw new PaymentProviderError({
        refusal: 'unknown-customer',
        message: `Unknown customer ${customer}.`,
      });
    }
    if (row.deletedAt) return;
    // Deleting a customer cancels its payable charges; a paid one is not refunded.
    const payable = await this.db
      .select({ id: fakeProviderCharge.id })
      .from(fakeProviderCharge)
      .where(
        and(
          eq(fakeProviderCharge.customerId, customer),
          eq(fakeProviderCharge.status, 'payable'),
        ),
      )
      .orderBy(asc(fakeProviderCharge.id));
    for (const { id } of payable) {
      await this.tryTransition({
        chargeId: id,
        from: ['payable'],
        set: { status: 'cancelled' },
        type: 'cancelled',
      });
    }
    await this.db
      .update(fakeProviderCustomer)
      .set({ deletedAt: toDate({ instant: now() }) })
      .where(eq(fakeProviderCustomer.id, customer));
  }

  async findChurchCustomers({
    churchId,
  }: FindChurchCustomersInput): Promise<ProviderCustomerReference[]> {
    const rows = await this.db
      .select({ id: fakeProviderCustomer.id })
      .from(fakeProviderCustomer)
      .where(
        and(
          eq(fakeProviderCustomer.churchId, churchId),
          isNull(fakeProviderCustomer.deletedAt),
        ),
      )
      .orderBy(asc(fakeProviderCustomer.id));
    return rows.map(({ id }) => id);
  }

  /** Authentic when the event id is one the fake emitted; headers carry nothing. */
  async parseWebhook({ body }: ParseWebhookInput): Promise<ParsedWebhook> {
    const parsed = WEBHOOK_BODY.safeParse(body);
    if (!parsed.success) return { outcome: 'refused', reason: 'malformed' };
    const { eventId } = parsed.data;
    // list-order: a lookup by primary key
    const [event] = await this.db
      .select({
        type: fakeProviderEvent.type,
        chargeId: fakeProviderEvent.chargeId,
        authorizationId: fakeProviderEvent.authorizationId,
      })
      .from(fakeProviderEvent)
      .where(eq(fakeProviderEvent.id, eventId));
    if (!event) return { outcome: 'refused', reason: 'unauthentic' };
    const { type, chargeId, authorizationId } = event;
    const target =
      chargeId !== null
        ? { kind: 'charge' as const, chargeId }
        : {
            kind: 'authorization' as const,
            authorizationId: authorizationId ?? '',
          };
    return { outcome: 'hint', hint: { eventId, type, target } };
  }

  /**
   * The payer paid. Paying a pending authorization's first charge activates
   * the authorization, with its own event; a Pix Automático charge's
   * instruction is done.
   */
  async confirm({
    chargeId,
    paidOn: day = providerToday(),
  }: ConfirmChargeInput): Promise<FakePaymentEvent> {
    const paidOn = toDateColumn({ day });
    const row = await this.requireRow({ chargeId });
    const instruction =
      row.authorizationId === null
        ? {}
        : { instructionStatus: 'done' as const };
    const event = await this.transition({
      chargeId,
      from: ['payable'],
      set: { status: 'paid', paidOn, ...instruction },
      type: 'confirmed',
    });
    // list-order: at most one authorization has this charge as its first
    const [pending] = await this.db
      .select({ id: fakeProviderAuthorization.id })
      .from(fakeProviderAuthorization)
      .where(
        and(
          eq(fakeProviderAuthorization.firstChargeId, chargeId),
          eq(fakeProviderAuthorization.status, 'created'),
        ),
      );
    if (pending) {
      await this.authorizationTransition({
        authorizationId: pending.id,
        from: ['created'],
        to: 'active',
        type: 'authorization-activated',
      });
    }
    return event;
  }

  async clearCancelledBoleto({
    chargeId,
    paidOn: day = providerToday(),
  }: ConfirmChargeInput): Promise<FakePaymentEvent> {
    return await this.transition({
      chargeId,
      from: ['cancelled'],
      set: { status: 'paid', paidOn: toDateColumn({ day }) },
      type: 'confirmed',
    });
  }

  async decline({ chargeId }: ChargeInput): Promise<FakePaymentEvent> {
    return await this.transition({
      chargeId,
      from: ['payable'],
      set: {},
      type: 'declined',
    });
  }

  async refund({
    chargeId,
    amountCents,
    on = providerToday(),
  }: RefundChargeInput): Promise<FakePaymentEvent> {
    const row = await this.requireRow({ chargeId });
    const { refundedCents, amountCents: chargedCents } = row;
    const left = chargedCents - refundedCents;
    const part = amountCents ?? left;
    if (!Number.isInteger(part) || part < 1 || part > left) {
      throw new PaymentProviderError({
        refusal: 'invalid-request',
        message: `Charge ${chargeId} has ${left} cents left to refund, not ${part}.`,
      });
    }
    const total = refundedCents + part;
    const whole = total === chargedCents;
    return await this.transition({
      chargeId,
      from: row.status === 'refunded' && left > 0 ? ['refunded'] : ['paid'],
      set: {
        status: 'refunded',
        refundedCents: total,
        refundedOn: toDateColumn({ day: on }),
      },
      type: whole ? 'refunded' : 'partially-refunded',
    });
  }

  async requestChargeback({
    chargeId,
  }: ChargeInput): Promise<FakePaymentEvent> {
    return await this.transition({
      chargeId,
      from: ['paid'],
      set: { status: 'chargeback-requested' },
      type: 'chargeback-requested',
    });
  }

  async loseChargeback({
    chargeId,
    on = providerToday(),
  }: LoseChargebackInput): Promise<FakePaymentEvent> {
    const chargebackLostOn = toDateColumn({ day: on });
    return await this.transition({
      chargeId,
      from: ['chargeback-requested'],
      set: { status: 'chargeback-lost', chargebackLostOn },
      type: 'chargeback-lost',
    });
  }

  async findChargeOfMonth({
    churchId,
    month,
  }: FindChargeOfMonthInput): Promise<ProviderCharge | null> {
    const first = firstOfMonth({ day: month });
    const next = addCalendarMonths({ day: month, months: 1 });
    const [row] = await this.db
      .select({ charge: fakeProviderCharge })
      .from(fakeProviderCharge)
      .innerJoin(
        fakeProviderCustomer,
        eq(fakeProviderCustomer.id, fakeProviderCharge.customerId),
      )
      .where(
        and(
          eq(fakeProviderCustomer.churchId, churchId),
          ne(fakeProviderCharge.status, 'cancelled'),
          gte(fakeProviderCharge.dueDay, toDateColumn({ day: first })),
          lt(fakeProviderCharge.dueDay, toDateColumn({ day: next })),
        ),
      )
      .orderBy(desc(fakeProviderCharge.createdAt), desc(fakeProviderCharge.id))
      .limit(1);
    return row ? chargeOf({ row: row.charge }) : null;
  }

  async listEnabledNotices({
    customer,
  }: CustomerNoticesInput): Promise<string[]> {
    if (!isId({ value: customer })) {
      throw new PaymentProviderError({
        refusal: 'unknown-customer',
        message: `Unknown customer ${customer}.`,
      });
    }
    // list-order: a lookup by primary key
    const [row] = await this.db
      .select({ enabledNotices: fakeProviderCustomer.enabledNotices })
      .from(fakeProviderCustomer)
      .where(eq(fakeProviderCustomer.id, customer));
    if (!row) {
      throw new PaymentProviderError({
        refusal: 'unknown-customer',
        message: `Unknown customer ${customer}.`,
      });
    }
    return row.enabledNotices;
  }

  async listEvents({ chargeId }: ChargeInput): Promise<FakePaymentEvent[]> {
    if (!isId({ value: chargeId })) return [];
    const rows = await this.db
      .select()
      .from(fakeProviderEvent)
      .where(eq(fakeProviderEvent.chargeId, chargeId))
      .orderBy(asc(fakeProviderEvent.position), asc(fakeProviderEvent.id));
    return rows.map(({ id, type, createdAt }) => ({
      eventId: id,
      type: type as FakePaymentEventType,
      chargeId,
      at: fromDate({ date: createdAt }),
    }));
  }

  async createAuthorization({
    customer,
    contractId,
    reference,
    amountCents,
    startDay,
  }: CreateAuthorizationInput): Promise<CreatedAuthorization> {
    if (!Number.isInteger(amountCents) || amountCents < this.minimumCents) {
      throw new PaymentProviderError({
        refusal: 'below-minimum',
        message: `A charge of ${amountCents} cents is below the minimum of ${this.minimumCents}.`,
      });
    }
    const validRequest =
      contractId.length > 0 &&
      contractId.length <= MAX_CONTRACT_ID_LENGTH &&
      compareCalendarDays({ left: startDay, right: providerToday() }) > 0;
    if (!validRequest) {
      throw new PaymentProviderError({
        refusal: 'invalid-request',
        message: `An authorization needs a contract id of 1 to ${MAX_CONTRACT_ID_LENGTH} characters and a start day after today.`,
      });
    }
    if (!(await this.isLiveCustomer({ customer }))) {
      throw new PaymentProviderError({
        refusal: 'unknown-customer',
        message: `Unknown customer ${customer}.`,
      });
    }
    const existing = await this.findLiveAuthorization({ contractId });
    if (existing) return await this.createdOf({ row: existing, customer });
    const live = await this.findLiveCharge({ reference });
    if (live) {
      throw new PaymentProviderError({
        refusal: 'wrong-state',
        message: `Reference ${reference} has live charge ${live.chargeId}.`,
      });
    }
    const firstChargeId = randomUUID();
    const dueDay = providerToday();
    const at = toDate({ instant: now() });
    await this.db.transaction(async (tx) => {
      // The live-contract index makes a concurrent create answer the other one.
      const [created] = await tx
        .insert(fakeProviderAuthorization)
        .values({
          customerId: customer,
          contractId,
          status: 'created',
          firstChargeId,
          createdAt: at,
        })
        .onConflictDoNothing()
        .returning({ id: fakeProviderAuthorization.id });
      if (!created) return;
      await tx.insert(fakeProviderCharge).values({
        id: firstChargeId,
        customerId: customer,
        reference,
        amountCents,
        dueDay: toDateColumn({ day: dueDay }),
        boletoValidUntil: toDateColumn({ day: dueDay }),
        status: 'payable',
        changedAt: at,
      });
    });
    const row = await this.findLiveAuthorization({ contractId });
    if (!row) {
      throw new Error(`Fake authorization for ${contractId} was not written.`);
    }
    return await this.createdOf({ row, customer });
  }

  async getAuthorization({
    authorizationId,
  }: AuthorizationInput): Promise<ProviderAuthorization | null> {
    const row = await this.findAuthorization({ authorizationId });
    return row ? authorizationOf({ row }) : null;
  }

  async cancelAuthorization({
    authorizationId,
  }: AuthorizationInput): Promise<void> {
    const row = await this.findAuthorization({ authorizationId });
    if (!row) throw unknownAuthorization({ value: authorizationId });
    await this.tryAuthorizationTransition({
      authorizationId,
      from: [...LIVE_AUTHORIZATION_STATUSES],
      to: 'cancelled',
      type: 'authorization-cancelled',
    });
  }

  async getInstruction({
    chargeId,
  }: ChargeInput): Promise<ProviderInstruction | null> {
    const row = await this.findRow({ chargeId });
    if (!row?.instructionStatus || !row.instructionDueDay) return null;
    return {
      status: row.instructionStatus,
      attempt: row.instructionAttempt,
      settlesOn: fromDateColumn({ date: row.instructionDueDay }),
    };
  }

  async requestRetry({ chargeId, day }: RequestRetryInput): Promise<void> {
    const row = await this.requireRow({ chargeId });
    const providerDay = providerToday();
    const lastDay = addCalendarDays({
      day: fromDateColumn({ date: row.dueDay }),
      days: RETRY_WINDOW_DAYS,
    });
    const validDay =
      compareCalendarDays({ left: day, right: providerDay }) > 0 &&
      compareCalendarDays({ left: day, right: lastDay }) <= 0;
    if (!validDay) {
      throw new PaymentProviderError({
        refusal: 'invalid-request',
        message: `Charge ${chargeId} may be retried after today and by ${lastDay}, not on ${day}.`,
      });
    }
    const authorization = row.authorizationId
      ? await this.findAuthorization({ authorizationId: row.authorizationId })
      : undefined;
    if (
      authorization?.status !== 'active' ||
      row.instructionAttempt >= MAX_RETRIES
    ) {
      throw new PaymentProviderError({
        refusal: 'wrong-state',
        message: `Charge ${chargeId} can't be retried: attempt ${row.instructionAttempt}, authorization ${authorization?.status ?? 'none'}.`,
      });
    }
    await this.instructionTransition({
      chargeId,
      from: ['refused'],
      set: {
        instructionStatus: 'scheduled',
        instructionAttempt: row.instructionAttempt + 1,
        instructionDueDay: toDateColumn({ day }),
      },
      type: 'instruction-scheduled',
    });
  }

  async scheduleInstruction({
    chargeId,
  }: ChargeInput): Promise<FakePaymentEvent> {
    return await this.instructionTransition({
      chargeId,
      from: ['awaiting'],
      set: { instructionStatus: 'scheduled' },
      type: 'instruction-scheduled',
    });
  }

  async refuseAttempt({ chargeId }: ChargeInput): Promise<FakePaymentEvent> {
    return await this.instructionTransition({
      chargeId,
      from: ['scheduled'],
      set: { instructionStatus: 'refused' },
      type: 'instruction-refused',
    });
  }

  async revokeAuthorization({
    authorizationId,
  }: AuthorizationInput): Promise<FakeAuthorizationEvent> {
    return await this.authorizationTransition({
      authorizationId,
      from: ['active'],
      to: 'cancelled',
      type: 'authorization-cancelled',
    });
  }

  async expireAuthorization({
    authorizationId,
  }: AuthorizationInput): Promise<FakeAuthorizationEvent> {
    return await this.authorizationTransition({
      authorizationId,
      from: [...LIVE_AUTHORIZATION_STATUSES],
      to: 'expired',
      type: 'authorization-expired',
    });
  }

  async refuseAuthorization({
    authorizationId,
  }: AuthorizationInput): Promise<FakeAuthorizationEvent> {
    return await this.authorizationTransition({
      authorizationId,
      from: ['created'],
      to: 'refused',
      type: 'authorization-refused',
    });
  }

  async listAuthorizationEvents({
    authorizationId,
  }: AuthorizationInput): Promise<FakeAuthorizationEvent[]> {
    if (!isId({ value: authorizationId })) return [];
    const rows = await this.db
      .select()
      .from(fakeProviderEvent)
      .where(eq(fakeProviderEvent.authorizationId, authorizationId))
      .orderBy(asc(fakeProviderEvent.position), asc(fakeProviderEvent.id));
    return rows.map(({ id, type, createdAt }) => ({
      eventId: id,
      type: type as FakeAuthorizationEventType,
      authorizationId,
      at: fromDate({ date: createdAt }),
    }));
  }

  /** The authorization with its first charge, for the customer that asked. */
  private async createdOf({
    row,
    customer,
  }: FakeAuthorizationRowInput &
    CustomerNoticesInput): Promise<CreatedAuthorization> {
    if (row.customerId !== customer) {
      throw new PaymentProviderError({
        refusal: 'invalid-request',
        message: `Contract ${row.contractId} is another customer's.`,
      });
    }
    const firstCharge = await this.requireRow({ chargeId: row.firstChargeId });
    return {
      authorization: authorizationOf({ row }),
      firstCharge: chargeOf({ row: firstCharge }),
      pix: authorizationPixOf({ row }),
    };
  }

  private async findLiveAuthorization({
    contractId,
  }: Pick<CreateAuthorizationInput, 'contractId'>): Promise<
    FakeAuthorizationRow | undefined
  > {
    // list-order: at most one live authorization per contract (the partial unique index)
    const [row] = await this.db
      .select()
      .from(fakeProviderAuthorization)
      .where(
        and(
          eq(fakeProviderAuthorization.contractId, contractId),
          inArray(fakeProviderAuthorization.status, [
            ...LIVE_AUTHORIZATION_STATUSES,
          ]),
        ),
      );
    return row;
  }

  /** A Pix Automático charge, or an authorization's first payment: no boleto. */
  private async isPixOnly({ row }: FakeChargeRowInput): Promise<boolean> {
    if (row.authorizationId !== null) return true;
    // list-order: at most one authorization has this charge as its first
    const [first] = await this.db
      .select({ id: fakeProviderAuthorization.id })
      .from(fakeProviderAuthorization)
      .where(eq(fakeProviderAuthorization.firstChargeId, row.id));
    return first !== undefined;
  }

  private async findAuthorization({
    authorizationId,
  }: AuthorizationInput): Promise<FakeAuthorizationRow | undefined> {
    if (!isId({ value: authorizationId })) return undefined;
    // list-order: a lookup by primary key
    const [row] = await this.db
      .select()
      .from(fakeProviderAuthorization)
      .where(eq(fakeProviderAuthorization.id, authorizationId));
    return row;
  }

  private async requireActiveAuthorization({
    authorizationId,
    customer,
  }: AuthorizationInput & CustomerNoticesInput): Promise<void> {
    const row = await this.findAuthorization({ authorizationId });
    if (!row || row.customerId !== customer) {
      throw unknownAuthorization({ value: authorizationId });
    }
    if (row.status !== 'active') {
      throw new PaymentProviderError({
        refusal: 'wrong-state',
        message: `Authorization ${authorizationId} is ${row.status}.`,
      });
    }
  }

  /** Changes a payable charge's instruction and writes its event, or refuses. */
  private async instructionTransition({
    chargeId,
    from,
    set,
    type,
  }: FakeInstructionTransitionInput): Promise<FakePaymentEvent> {
    const row = await this.requireRow({ chargeId });
    const at = now();
    const atDate = toDate({ instant: at });
    const event = await this.db.transaction(async (tx) => {
      const [changed] = await tx
        .update(fakeProviderCharge)
        .set({ ...set, changedAt: atDate })
        .where(
          and(
            eq(fakeProviderCharge.id, chargeId),
            eq(fakeProviderCharge.status, 'payable'),
            isNotNull(fakeProviderCharge.authorizationId),
            inArray(fakeProviderCharge.instructionStatus, from),
          ),
        )
        .returning({ id: fakeProviderCharge.id });
      if (!changed) return null;
      const [written] = await tx
        .insert(fakeProviderEvent)
        .values({ chargeId, type, createdAt: atDate })
        .returning({ id: fakeProviderEvent.id });
      if (!written) {
        throw new Error(`Fake event for ${chargeId} was not written.`);
      }
      return { eventId: written.id, type, chargeId, at };
    });
    if (event) return event;
    throw new PaymentProviderError({
      refusal: 'wrong-state',
      message: `Charge ${chargeId} is ${row.status}, its instruction ${row.instructionStatus ?? 'none'}: no ${type}.`,
    });
  }

  private async authorizationTransition(
    input: FakeAuthorizationTransitionInput,
  ): Promise<FakeAuthorizationEvent> {
    const event = await this.tryAuthorizationTransition(input);
    if (event) return event;
    const { authorizationId, type } = input;
    const row = await this.findAuthorization({ authorizationId });
    if (!row) throw unknownAuthorization({ value: authorizationId });
    throw new PaymentProviderError({
      refusal: 'wrong-state',
      message: `Authorization ${authorizationId} is ${row.status}: no ${type}.`,
    });
  }

  /**
   * The event, or null when the authorization isn't in one of `from`. Ending
   * it cancels its charges' instructions still to settle; the charges stay
   * payable.
   */
  private async tryAuthorizationTransition({
    authorizationId,
    from,
    to,
    type,
  }: FakeAuthorizationTransitionInput): Promise<FakeAuthorizationEvent | null> {
    if (!isId({ value: authorizationId })) return null;
    const at = now();
    const atDate = toDate({ instant: at });
    return await this.db.transaction(async (tx) => {
      const [changed] = await tx
        .update(fakeProviderAuthorization)
        .set({ status: to })
        .where(
          and(
            eq(fakeProviderAuthorization.id, authorizationId),
            inArray(fakeProviderAuthorization.status, from),
          ),
        )
        .returning({ id: fakeProviderAuthorization.id });
      if (!changed) return null;
      if (to !== 'active') {
        await tx
          .update(fakeProviderCharge)
          .set({ instructionStatus: 'cancelled', changedAt: atDate })
          .where(
            and(
              eq(fakeProviderCharge.authorizationId, authorizationId),
              inArray(fakeProviderCharge.instructionStatus, [
                'awaiting',
                'scheduled',
                'refused',
              ]),
            ),
          );
      }
      const [event] = await tx
        .insert(fakeProviderEvent)
        .values({ authorizationId, type, createdAt: atDate })
        .returning({ id: fakeProviderEvent.id });
      if (!event) {
        throw new Error(`Fake event for ${authorizationId} was not written.`);
      }
      return { eventId: event.id, type, authorizationId, at };
    });
  }

  private async isLiveCustomer({
    customer,
  }: CustomerNoticesInput): Promise<boolean> {
    if (!isId({ value: customer })) return false;
    // list-order: a lookup by primary key
    const [row] = await this.db
      .select({ id: fakeProviderCustomer.id })
      .from(fakeProviderCustomer)
      .where(
        and(
          eq(fakeProviderCustomer.id, customer),
          isNull(fakeProviderCustomer.deletedAt),
        ),
      );
    return row !== undefined;
  }

  private async findRow({
    chargeId,
  }: ChargeInput): Promise<FakeChargeRow | undefined> {
    if (!isId({ value: chargeId })) return undefined;
    // list-order: a lookup by primary key
    const [row] = await this.db
      .select()
      .from(fakeProviderCharge)
      .where(eq(fakeProviderCharge.id, chargeId));
    return row;
  }

  private async requireRow({ chargeId }: ChargeInput): Promise<FakeChargeRow> {
    const row = await this.findRow({ chargeId });
    if (!row)
      throw new PaymentProviderError({
        refusal: 'unknown-charge',
        message: `Unknown charge ${chargeId}.`,
      });
    return row;
  }

  /** Changes the charge and writes its event, or refuses a charge in another state. */
  private async transition(
    input: FakeTransitionInput,
  ): Promise<FakePaymentEvent> {
    const event = await this.tryTransition(input);
    if (event) return event;
    const { chargeId, type } = input;
    const row = await this.requireRow({ chargeId });
    throw new PaymentProviderError({
      refusal: 'wrong-state',
      message: `Charge ${chargeId} is ${row.status}: no ${type}.`,
    });
  }

  /** The event, or null when the charge isn't in one of `from`. */
  private async tryTransition({
    chargeId,
    from,
    set,
    type,
  }: FakeTransitionInput): Promise<FakePaymentEvent | null> {
    if (!isId({ value: chargeId })) return null;
    const at = now();
    const atDate = toDate({ instant: at });
    return await this.db.transaction(async (tx) => {
      const [changed] = await tx
        .update(fakeProviderCharge)
        .set({ ...set, changedAt: atDate })
        .where(
          and(
            eq(fakeProviderCharge.id, chargeId),
            inArray(fakeProviderCharge.status, from),
          ),
        )
        .returning({ id: fakeProviderCharge.id });
      if (!changed) return null;
      const [event] = await tx
        .insert(fakeProviderEvent)
        .values({ chargeId, type, createdAt: atDate })
        .returning({ id: fakeProviderEvent.id });
      if (!event)
        throw new Error(`Fake event for ${chargeId} was not written.`);
      return { eventId: event.id, type, chargeId, at };
    });
  }
}
