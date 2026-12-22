import { organization, type TenancyWriter } from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { isCalendarDay, parseCalendarDay } from '@lunalabs/time';
import { eq, or } from 'drizzle-orm';
import { z } from 'zod';
import type {
  FakePaymentEvent,
  FakePaymentProvider,
} from '@/modules/billing/domain/contracts/infrastructure/fake-payment-provider';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';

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
  /** The Church's slug or id. */
  church: string;
  /** `yyyy-MM`: the month the charge is due in. */
  month: string;
  event: string;
}

export interface SimulatedPayment {
  chargeId: string;
  event: FakePaymentEvent;
}

const MONTH = /^\d{4}-\d{2}$/;
const UUID = z.uuid();

/**
 * Drives the fake provider's charge of a Church's month (spec #1551 section
 * 14): the payer paid, a card failed, the money went back (a requested
 * chargeback is then lost), or the payer asked their bank for it. The fake writes the event its webhook carries; the
 * normal webhook-hint path (ticket 4) applies it.
 */
export async function simulatePayment({
  db,
  fake,
  church,
  month,
  event,
}: SimulatePaymentInput): Promise<SimulatedPayment> {
  const simulated = SIMULATED_PAYMENT_EVENTS.find((known) => known === event);
  if (!simulated) {
    throw new Error(
      `The event must be one of ${SIMULATED_PAYMENT_EVENTS.join(', ')}, not "${event}".`,
    );
  }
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

  const charge = await fake.findChargeOfMonth({
    churchId: ChurchId.from(found.id),
    month: parseCalendarDay({ value: firstDay }),
  });
  if (!charge) {
    throw new NotFoundError(
      `Church "${church}" has no charge due in ${month}.`,
    );
  }
  const { chargeId, state } = charge;
  // Asaas reports a lost chargeback as PAYMENT_REFUNDED: "refund" on a
  // charge with a chargeback requested loses it.
  const refund =
    state.status === 'chargeback-requested'
      ? () => fake.loseChargeback({ chargeId })
      : () => fake.refund({ chargeId });
  const emitted =
    simulated === 'confirm'
      ? await fake.confirm({ chargeId })
      : simulated === 'fail'
        ? await fake.decline({ chargeId })
        : simulated === 'refund'
          ? await refund()
          : await fake.requestChargeback({ chargeId });
  return { chargeId, event: emitted };
}
