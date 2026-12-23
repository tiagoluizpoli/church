import {
  fakeProviderCharge,
  fakeProviderCustomer,
  fakeProviderEvent,
} from '@church/db';
import {
  addCalendarDays,
  addCalendarMonths,
  type CalendarDay,
  calendarDayBounds,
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
  isNull,
  lt,
  ne,
  or,
} from 'drizzle-orm';
import { z } from 'zod';
import type {
  ConfirmChargeInput,
  CustomerNoticesInput,
  FakePaymentEvent,
  FakePaymentEventType,
  FakePaymentProvider,
  FindChargeOfMonthInput,
  LoseChargebackInput,
  RefundChargeInput,
} from '../../domain/contracts/infrastructure/fake-payment-provider';
import type {
  CancelChargeResult,
  ChangedChargesPage,
  ChargeInput,
  CreateChargeInput,
  DeleteCustomerInput,
  EnsureCustomerInput,
  EnsuredCustomer,
  FindChangedChargesInput,
  ParsedWebhook,
  ParseWebhookInput,
  PaymentInstructions,
  ProviderCharge,
  ProviderChargeState,
} from '../../domain/contracts/infrastructure/payment-provider';
import { PaymentProviderError } from '../../domain/errors/payment-provider-error';
import type {
  DbFakePaymentProviderInput,
  FakeChargeRow,
  FakeChargeRowInput,
  FakeCursor,
  FakeCursorInput,
  FakeIdInput,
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

const UUID = z.uuid();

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

function chargeOf({ row }: FakeChargeRowInput): ProviderCharge {
  const { id, customerId, reference, amountCents, dueDay } = row;
  return {
    chargeId: id,
    customer: customerId,
    reference,
    amountCents,
    dueDay: fromDateColumn({ date: dueDay }),
    state: stateOf({ row }),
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
      })
      .onConflictDoNothing();
    // list-order: at most one live charge per reference (the partial unique index)
    const [row] = await this.db
      .select()
      .from(fakeProviderCharge)
      .where(and(eq(fakeProviderCharge.reference, reference), LIVE_CHARGE));
    if (!row) {
      throw new Error(`Fake charge for ${reference} was not written.`);
    }
    return chargeOf({ row });
  }

  async getCharge({ chargeId }: ChargeInput): Promise<ProviderCharge | null> {
    const row = await this.findRow({ chargeId });
    return row ? chargeOf({ row }) : null;
  }

  async cancelCharge({ chargeId }: ChargeInput): Promise<CancelChargeResult> {
    const row = await this.requireRow({ chargeId });
    if (row.status === 'payable') {
      const cancelled = await this.tryTransition({
        chargeId,
        from: ['payable'],
        set: { status: 'cancelled' },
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
      boleto: {
        line: `FAKE-BOLETO-${row.id}`,
        pdfUrl: null,
        validUntil: fromDateColumn({ date: row.boletoValidUntil }),
      },
      cardPageUrl: null,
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
      })
      .from(fakeProviderEvent)
      .where(eq(fakeProviderEvent.id, eventId));
    if (!event) return { outcome: 'refused', reason: 'unauthentic' };
    const { type, chargeId } = event;
    return {
      outcome: 'hint',
      hint: { eventId, type, target: { kind: 'charge', chargeId } },
    };
  }

  async confirm({
    chargeId,
    paidOn: day = providerToday(),
  }: ConfirmChargeInput): Promise<FakePaymentEvent> {
    const paidOn = toDateColumn({ day });
    return await this.transition({
      chargeId,
      from: ['payable'],
      set: { status: 'paid', paidOn },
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
    return rows.map(({ id, type, chargeId: eventChargeId, createdAt }) => ({
      eventId: id,
      type: type as FakePaymentEventType,
      chargeId: eventChargeId,
      at: fromDate({ date: createdAt }),
    }));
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
