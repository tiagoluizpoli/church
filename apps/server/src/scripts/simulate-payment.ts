import { bill, charge, organization, type TenancyWriter } from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import {
  type CalendarDay,
  compareCalendarDays,
  isCalendarDay,
  now,
  parseCalendarDay,
  toDateColumn,
  today,
} from '@lunalabs/time';
import { and, desc, eq, or } from 'drizzle-orm';
import { z } from 'zod';
import type { IPaymentHintRecorder } from '@/modules/billing/domain/contracts/application/payment-hint-recorder';
import type {
  FakePaymentEvent,
  FakePaymentProvider,
} from '@/modules/billing/domain/contracts/infrastructure/fake-payment-provider';

/** What the Platform Operator can make happen to a Church's charge. */
export const SIMULATED_PAYMENT_EVENTS = [
  'confirm',
  'fail',
  'refund',
  'chargeback',
] as const;

export interface SimulatePaymentInput {
  db: TenancyWriter;
  fake: FakePaymentProvider;
  /** Stores the event's hint, as the webhook route does for the fake's webhook. */
  recorder: IPaymentHintRecorder;
  /** The Church's slug or id. */
  church: string;
  /** `yyyy-MM`: the month of the Bill whose charge it is. */
  month: string;
  event: string;
  /** `yyyy-MM-dd`, with `confirm` only: the day the payer paid; we learn it now. */
  paidOn?: string;
  /** `yyyy-MM-dd`, with `refund` only: the day the money went back or the chargeback was lost. */
  on?: string;
}

export interface ParseSimulatedDayInput {
  flag: string;
  value: string;
}

export interface SimulatedPayment {
  chargeId: string;
  event: FakePaymentEvent;
}

const MONTH = /^\d{4}-\d{2}$/;
const UUID = z.uuid();
// The fake's days, as the provider counts them.
const PROVIDER_TIME_ZONE = 'America/Sao_Paulo';

/** A day the operator names, never one after today: the provider can't report the future. */
function parseSimulatedDay({
  flag,
  value,
}: ParseSimulatedDayInput): CalendarDay {
  if (!isCalendarDay({ value })) {
    throw new Error(`--${flag} must be yyyy-MM-dd, not "${value}".`);
  }
  const day = parseCalendarDay({ value });
  const providerToday = today({ instant: now(), timeZone: PROVIDER_TIME_ZONE });
  if (compareCalendarDays({ left: day, right: providerToday }) > 0) {
    throw new Error(`--${flag} can't be after today (${providerToday}).`);
  }
  return day;
}

/**
 * Drives the fake provider's charge of a Church's month (spec #1551 section
 * 14): the payer paid, a card failed, the money went back (a requested
 * chargeback is then lost), or the payer asked their bank for it. The charge
 * is the newest of the Church's Bill of that month. The fake writes the event
 * its webhook carries, and the hint is stored as the webhook route stores
 * one: `billing.process-payment-events` then reads the charge again and
 * applies it, so the Bill changes on that job's next run.
 */
export async function simulatePayment({
  db,
  fake,
  recorder,
  church,
  month,
  event,
  paidOn,
  on,
}: SimulatePaymentInput): Promise<SimulatedPayment> {
  const simulated = SIMULATED_PAYMENT_EVENTS.find((known) => known === event);
  if (!simulated) {
    throw new Error(
      `The event must be one of ${SIMULATED_PAYMENT_EVENTS.join(', ')}, not "${event}".`,
    );
  }
  if (paidOn !== undefined && simulated !== 'confirm') {
    throw new Error('--paid-on goes with --event confirm only.');
  }
  if (on !== undefined && simulated !== 'refund') {
    throw new Error('--on goes with --event refund only.');
  }
  const paidDay =
    paidOn === undefined
      ? undefined
      : parseSimulatedDay({ flag: 'paid-on', value: paidOn });
  const refundDay =
    on === undefined ? undefined : parseSimulatedDay({ flag: 'on', value: on });
  const firstDay = `${month}-01`;
  if (!MONTH.test(month) || !isCalendarDay({ value: firstDay })) {
    throw new Error(`--month must be yyyy-MM, not "${month}".`);
  }
  const byId = UUID.safeParse(church).success
    ? eq(organization.id, church)
    : undefined;
  // list-order: a lookup by unique slug or primary key
  const [found] = await db
    .select({ id: organization.id })
    .from(organization)
    .where(or(eq(organization.slug, church), byId));
  if (!found) throw new NotFoundError(`No Church "${church}".`);

  const billMonth = toDateColumn({
    day: parseCalendarDay({ value: firstDay }),
  });
  // list-order: the Bill's newest charge first, then by id for a tie
  const [newest] = await db
    .select({ reference: charge.reference })
    .from(charge)
    .innerJoin(bill, eq(bill.id, charge.billId))
    .where(
      and(
        eq(bill.churchId, found.id),
        eq(bill.month, billMonth),
        eq(charge.provider, 'fake'),
      ),
    )
    .orderBy(desc(charge.createdAt), desc(charge.id))
    .limit(1);
  const read = newest && (await fake.getCharge({ chargeId: newest.reference }));
  if (!read) {
    throw new NotFoundError(
      `Church "${church}" has no charge for its Bill of ${month}.`,
    );
  }
  const { chargeId, state } = read;
  // Asaas reports a lost chargeback as PAYMENT_REFUNDED: "refund" on a
  // charge with a chargeback requested loses it.
  const refund =
    state.status === 'chargeback-requested'
      ? () => fake.loseChargeback({ chargeId, on: refundDay })
      : () => fake.refund({ chargeId, on: refundDay });
  const emitted =
    simulated === 'confirm'
      ? await fake.confirm({ chargeId, paidOn: paidDay })
      : simulated === 'fail'
        ? await fake.decline({ chargeId })
        : simulated === 'refund'
          ? await refund()
          : await fake.requestChargeback({ chargeId });
  const recorded = await recorder.record({
    headers: {},
    body: { eventId: emitted.eventId },
  });
  if (recorded.outcome === 'refused') {
    throw new Error(
      `The fake's event ${emitted.eventId} was refused: ${recorded.reason}.`,
    );
  }
  return { chargeId, event: emitted };
}
