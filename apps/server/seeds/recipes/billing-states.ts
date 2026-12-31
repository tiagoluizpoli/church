import { appConfig } from '@church/app-config';
import {
  bill,
  billedMonth,
  billingProfile,
  billLine,
  churchModule,
  courtesyPeriod,
  cycle,
  event,
  eventTimeBlock,
  fakeProviderInvoice,
  graceTimeline,
  memberCount,
  organization,
  serviceInvoice,
  user,
} from '@church/db';
import {
  addCalendarDays,
  addCalendarMonths,
  addMinutes,
  type CalendarDay,
  firstOfMonth,
  now,
  parseTimeOfDay,
  toDate,
  toDateColumn,
  today,
  toInstant,
} from '@lunalabs/time';
import { hashPassword } from 'better-auth/crypto';
import { and, eq, inArray } from 'drizzle-orm';
import {
  BILLING_STATES_BILLS,
  BILLING_STATES_BLUEPRINT,
  BILLING_STATES_COURTESY_DAYS_LEFT,
  BILLING_STATES_INVOICED_BILLS,
  BILLING_STATES_LATE_BILLS,
  BILLING_STATES_WAIVED_BILL,
} from '../blueprints/billing-states';
import { SEED_PERSONA_PASSWORD } from '../blueprints/credentials';
import {
  buildProvisionedChurch,
  redeemChurchInvitation,
} from '../builders/church';
import { buildAuthenticatableUser } from '../builders/identity';
import { requireInsertedRow } from '../builders/require-inserted-row';
import type {
  SeededChurchSummary,
  SeedRecipe,
  SeedRecipeLoadInput,
  SeedWriter,
} from '../recipe';
import type { SeededPersona } from './minimal-church';
import { billDueDayOf } from '@/modules/billing/domain/services/bill/bill-due-day';
import {
  invoiceCustomerReference,
  serviceInvoiceReference,
} from '@/modules/billing/domain/services/invoice/invoice-reference';
import { MEMBER_RANGES } from '@/modules/billing/domain/services/pricing/member-range';
import { earliestTurnOffOf } from '@/modules/billing/domain/services/trial/earliest-turn-off';
import { trialDaysOf } from '@/modules/billing/domain/services/trial/trial-days';

type BillingStateKey = keyof typeof BILLING_STATES_BLUEPRINT;

export interface BillingStatesRecipeResult {
  churches: Record<
    BillingStateKey,
    { church: SeededChurchSummary; owner: SeededPersona }
  >;
}

export interface CreateBillingStatesRecipeInput {
  /** The seed's base date; omitted, today in the Churches' time zone. */
  anchor?: CalendarDay;
}

const { trialDays, rangeApproachingRatio } = appConfig.billing;
/** The most a Lock waits for a running time block (spec #1552): 24 h. */
const LOCK_WAIT_CAP_MINUTES = 24 * 60;
const TIMEZONE = BILLING_STATES_BLUEPRINT.trialEndingSoon.church.timezone;

/** 00:00 on `day` in the Churches' time zone, as the seed builder starts a Trial. */
const midnightOf = (day: CalendarDay) =>
  toInstant({
    day,
    time: parseTimeOfDay({ value: '00:00' }),
    timeZone: TIMEZONE,
  });

/** Whatever an earlier load left: a reload replaces it, as the E2E recipes do. */
async function purgeBillingStates({ db }: { db: SeedWriter }): Promise<void> {
  const blueprints = Object.values(BILLING_STATES_BLUEPRINT);
  const churchIds = blueprints.map(({ church }) => church.id);
  const userIds = blueprints.map(({ owner }) => owner.userId);
  const invoicedBills = Object.values(BILLING_STATES_INVOICED_BILLS);
  // A Bill outlives its Church (Q24): delete it by id, before its Church.
  const billIds = [
    ...Object.values(BILLING_STATES_BILLS),
    ...Object.values(BILLING_STATES_LATE_BILLS),
    ...invoicedBills,
    BILLING_STATES_WAIVED_BILL,
  ].map(({ id }) => id);
  await db.delete(billedMonth).where(inArray(billedMonth.billId, billIds));
  // Its Service Invoices go with it; the fake provider's side does not.
  await db.delete(bill).where(inArray(bill.id, billIds));
  const invoiceIds = invoicedBills.flatMap(({ invoice }) =>
    invoice ? [invoice.id] : [],
  );
  await db
    .delete(fakeProviderInvoice)
    .where(inArray(fakeProviderInvoice.id, invoiceIds));
  await db.delete(organization).where(inArray(organization.id, churchIds));
  await db.delete(user).where(inArray(user.id, userIds));
}

interface WaitForMonthEndInput {
  db: SeedWriter;
  churchId: string;
  ownerId: string;
  anchor: CalendarDay;
  trialStartDay: CalendarDay;
}

/** The Owner asked on the base date to turn Scheduling off; it costs money, so it waits. */
async function waitForMonthEnd({
  db,
  churchId,
  ownerId,
  anchor,
  trialStartDay,
}: WaitForMonthEndInput): Promise<void> {
  const at = midnightOf(anchor);
  const { chargeableFrom } = trialDaysOf({
    startedAt: midnightOf(trialStartDay),
    timeZone: TIMEZONE,
    trialDays,
  });
  const appliesNotBefore = earliestTurnOffOf({
    chargeableFrom,
    at,
    timeZone: TIMEZONE,
  });
  // As the app asks it: not due yet, so the first due run of the job sets the
  // latest time (spec #1552); the view plans it from the 1st.
  await db
    .update(churchModule)
    .set({
      offKind: 'requested',
      offRequestedAt: toDate({ instant: at }),
      offAppliesNotBefore: toDate({ instant: appliesNotBefore }),
      offLatestAt: null,
      offRequestedById: ownerId,
    })
    .where(
      and(
        eq(churchModule.churchId, churchId),
        eq(churchModule.module, 'scheduling'),
      ),
    );
}

/** A fictional payer; the CNPJ is the documentation's example. */
const SEED_PAYER = {
  legalName: 'Igreja Fatura Ltda',
  documentType: 'cnpj',
  document: '11222333000181',
  email: 'tesouraria@igreja-fatura.test',
  street: 'Rua das Flores',
  number: '120',
  complement: null,
  bairro: 'Centro',
  city: 'Campinas',
  uf: 'SP',
  cep: '13010001',
} as const;

/** Volunteer Scheduling's launch price for 0–150 members, in reais. */
const FIRST_RANGE_PRICE_REAIS = 50;

interface SeedBill {
  id: string;
  status: 'unpaid' | 'paid' | 'forgiven';
  hasPayer: boolean;
  month: CalendarDay;
  issuedOn: CalendarDay;
  dueOn: CalendarDay;
  /** When the payer was given after issue; omitted, the Bill had it at issue. */
  payerAttachedOn?: CalendarDay;
  /** When a paid Bill was paid; omitted, the base date. */
  paidOn?: CalendarDay;
}

interface InsertSeedBillInput {
  db: SeedWriter;
  seedBill: SeedBill;
  churchId: string;
  churchName: string;
  /** The seed's base date: the day a paid Bill was paid, unless it says. */
  anchor: CalendarDay;
}

/**
 * A Bill as `billing.issue-bills` writes it, with its Billed-month row so the
 * job doesn't issue another: one full month of Scheduling at R$ 50. An unpaid
 * one with a payer gets its charge from `billing.create-charges`.
 */
async function insertSeedBill({
  db,
  seedBill,
  churchId,
  churchName,
  anchor,
}: InsertSeedBillInput): Promise<void> {
  const { id, status, hasPayer, month, issuedOn, dueOn, payerAttachedOn } =
    seedBill;
  const { paidOn = anchor } = seedBill;
  const lastDay = addCalendarDays({
    day: addCalendarMonths({ day: month, months: 1 }),
    days: -1,
  });
  const issuedAt = toDate({ instant: midnightOf(issuedOn) });
  const totalCentavos = FIRST_RANGE_PRICE_REAIS * 100;
  const payer = SEED_PAYER;
  if (hasPayer) {
    await db
      .insert(billingProfile)
      .values({ churchId, ...payer, savedAt: issuedAt })
      // A Church with several Bills has one Billing Profile.
      .onConflictDoNothing();
  }
  await db.insert(bill).values({
    id,
    churchId,
    month: toDateColumn({ day: month }),
    issuedAt,
    dueOn: toDateColumn({ day: dueOn }),
    memberCount: 1,
    memberRange: 1,
    memberRangeFrom: 0,
    memberRangeUpTo: MEMBER_RANGES[0]?.upTo ?? null,
    totalCentavos,
    churchName,
    ...(hasPayer && {
      payerLegalName: payer.legalName,
      payerDocumentType: payer.documentType,
      payerDocument: payer.document,
      payerEmail: payer.email,
      payerStreet: payer.street,
      payerNumber: payer.number,
      payerBairro: payer.bairro,
      payerCity: payer.city,
      payerUf: payer.uf,
      payerCep: payer.cep,
    }),
    ...(payerAttachedOn && {
      payerAttachedAt: toDate({ instant: midnightOf(payerAttachedOn) }),
    }),
    status,
    ...(status === 'forgiven' && { forgivenReason: 'waived' as const }),
    ...(status === 'paid' && {
      paidOn: toDateColumn({ day: paidOn }),
      paidWith: 'pix' as const,
      paidLearntAt: toDate({ instant: midnightOf(paidOn) }),
    }),
  });
  await db.insert(billLine).values({
    billId: id,
    module: 'scheduling',
    kind: 'full',
    firstDay: toDateColumn({ day: month }),
    lastDay: toDateColumn({ day: lastDay }),
    days: Number(lastDay.slice(8)),
    unitPriceReais: FIRST_RANGE_PRICE_REAIS,
    amountCentavos: totalCentavos,
  });
  await db.insert(billedMonth).values({
    churchId,
    month: toDateColumn({ day: month }),
    billId: id,
    settledAt: issuedAt,
  });
}

interface SeedInvoicedBillsInput {
  db: SeedWriter;
  churchId: string;
  churchName: string;
  anchor: CalendarDay;
}

/**
 * A Bill in each Service Invoice state, a month apart, with the fake
 * provider's side of each invoice, so its jobs and the download find it. The
 * one being issued was sent as the seed loads: it reads late a day later.
 */
async function seedInvoicedBills({
  db,
  churchId,
  churchName,
  anchor,
}: SeedInvoicedBillsInput): Promise<void> {
  const thisMonth = firstOfMonth({ day: anchor });
  const invoicedBills = Object.values(BILLING_STATES_INVOICED_BILLS);
  for (const { id: billId, monthsAgo, invoice } of invoicedBills) {
    const isCurrent = monthsAgo === 0;
    const month = addCalendarMonths({ day: thisMonth, months: -monthsAgo });
    const issuedOn = isCurrent ? anchor : month;
    const dueOn = billDueDayOf({ month, issuedOn });
    const paidOn = isCurrent ? anchor : dueOn;
    await insertSeedBill({
      db,
      churchId,
      churchName,
      anchor,
      seedBill: {
        id: billId,
        status: invoice ? 'paid' : 'forgiven',
        hasPayer: true,
        month,
        issuedOn,
        dueOn,
        paidOn,
      },
    });
    if (!invoice) continue;
    const { id, state, providerState } = invoice;
    const sentAt = toDate({ instant: isCurrent ? now() : midnightOf(paidOn) });
    const customerReference = invoiceCustomerReference({ billId });
    await db.insert(fakeProviderInvoice).values({
      id,
      reference: serviceInvoiceReference({ serviceInvoiceId: id }),
      customerReference,
      amountCents: FIRST_RANGE_PRICE_REAIS * 100,
      issuedOn: toDateColumn({ day: paidOn }),
      state: providerState,
      createdAt: sentAt,
    });
    await db.insert(serviceInvoice).values({
      id,
      billId,
      provider: 'fake',
      state,
      origin: 'job',
      createdAt: sentAt,
      triedAt: sentAt,
      sentAt,
      stateReadAt: sentAt,
      providerInvoiceId: id,
      providerCustomerId: customerReference,
      ...(state === 'cancelled' && { cancelRequestedAt: sentAt }),
    });
  }
}

interface SettleMonthInput {
  db: SeedWriter;
  churchId: string;
  month: CalendarDay;
}

/** A month the issuing job looked at and billed nothing for. */
async function settleMonth({
  db,
  churchId,
  month,
}: SettleMonthInput): Promise<void> {
  await db.insert(billedMonth).values({
    churchId,
    month: toDateColumn({ day: month }),
    billId: null,
    settledAt: toDate({ instant: midnightOf(month) }),
  });
}

interface SchedulingModuleOfInput {
  churchId: string;
}

const schedulingModuleOf = ({ churchId }: SchedulingModuleOfInput) =>
  and(
    eq(churchModule.churchId, churchId),
    eq(churchModule.module, 'scheduling'),
  );

/** Days after the due day each notice of a seeded Grace Period went out. */
const FIRST_NOTICE_DAYS = 5;
const REMINDER_DAYS = 7;
const LAST_NOTICE_DAYS = 12;
/** The default Grace Period: the Lock falls this many days after the due day. */
const GRACE_DAYS = 15;

interface LateChurchInput {
  db: SeedWriter;
  churchId: string;
  churchName: string;
  key: keyof typeof BILLING_STATES_LATE_BILLS;
  anchor: CalendarDay;
}

/**
 * A late Church's Bill and Grace Period timeline, written directly: every
 * notice due before the base date has gone out, so the job sends none again.
 * A payer is attached the day after the due day, so the Bill is overdue from
 * its due day whenever its charge is created.
 */
async function seedLateBill({
  db,
  churchId,
  churchName,
  key,
  anchor,
}: LateChurchInput): Promise<void> {
  const { id, dueDaysAgo, hasPayer } = BILLING_STATES_LATE_BILLS[key];
  const dueOn = addCalendarDays({ day: anchor, days: -dueDaysAgo });
  const month = firstOfMonth({ day: dueOn });
  await insertSeedBill({
    db,
    churchId,
    churchName,
    anchor,
    seedBill: {
      id,
      status: 'unpaid',
      hasPayer,
      month,
      issuedOn: month,
      dueOn,
      ...(hasPayer && {
        payerAttachedOn: addCalendarDays({ day: dueOn, days: 1 }),
      }),
    },
  });
  // This month was looked at too, so the issuer leaves the Church as seeded.
  const currentMonth = firstOfMonth({ day: anchor });
  if (currentMonth !== month) {
    await settleMonth({ db, churchId, month: currentMonth });
  }
  const sentAfter = (days: number) =>
    dueDaysAgo >= days
      ? toDate({
          instant: midnightOf(addCalendarDays({ day: dueOn, days })),
        })
      : null;
  const lastNoticeSentAt = sentAfter(LAST_NOTICE_DAYS);
  const lockOn = addCalendarDays({ day: dueOn, days: GRACE_DAYS });
  await db.insert(graceTimeline).values({
    billId: id,
    startsOn: toDateColumn({ day: dueOn }),
    firstNoticeSentAt: sentAfter(FIRST_NOTICE_DAYS),
    reminderSentAt: sentAfter(REMINDER_DAYS),
    lastNoticeSentAt,
    namedLockOn: lastNoticeSentAt && toDateColumn({ day: lockOn }),
    lockAskedAt: sentAfter(GRACE_DAYS),
  });
}

interface RunningBlockInput {
  db: SeedWriter;
  churchId: string;
  anchor: CalendarDay;
}

/** How long the block that holds the waiting Lock runs, from seed time: 6 h. */
const RUNNING_BLOCK_MINUTES = 6 * 60;

/** An Event in an open Cycle with a time block running from now. */
async function seedRunningBlock({
  db,
  churchId,
  anchor,
}: RunningBlockInput): Promise<void> {
  const start = now();
  const end = addMinutes({ instant: start, minutes: RUNNING_BLOCK_MINUTES });
  const startDate = toDate({ instant: start });
  const endDate = toDate({ instant: end });
  const month = firstOfMonth({ day: anchor });
  const cycles = await db
    .insert(cycle)
    .values({
      churchId,
      name: 'Ciclo em andamento',
      startDate: toDateColumn({ day: month }),
      endDate: toDateColumn({
        day: addCalendarMonths({ day: month, months: 2 }),
      }),
      state: 'open',
      hasBeenOpened: true,
    })
    .returning();
  const { id: cycleId } = requireInsertedRow({
    rows: cycles,
    description: 'the running Cycle',
  });
  const events = await db
    .insert(event)
    .values({
      churchId,
      cycleId,
      title: 'Ensaio geral',
      start: startDate,
      end: endDate,
      status: 'scheduled',
    })
    .returning();
  const { id: eventId } = requireInsertedRow({
    rows: events,
    description: 'the running Event',
  });
  await db
    .insert(eventTimeBlock)
    .values({ churchId, eventId, startTime: startDate, endTime: endDate });
}

export function createBillingStatesRecipe({
  anchor: requestedAnchor,
}: CreateBillingStatesRecipeInput): SeedRecipe<BillingStatesRecipeResult> {
  return {
    name: 'billing-states',
    async load({ db }: SeedRecipeLoadInput) {
      const anchor =
        requestedAnchor ?? today({ instant: now(), timeZone: TIMEZONE });
      const daysBefore = (days: number) =>
        addCalendarDays({ day: anchor, days: -days });
      // Its last day three days after the base date.
      const endingSoonStart = daysBefore(trialDays - 1 - 3);
      // Used ten days before the base date.
      const usedStart = daysBefore(trialDays + 10);
      const trialStartOf: Record<BillingStateKey, CalendarDay> = {
        trialEndingSoon: endingSoonStart,
        costingMoney: usedStart,
        turningOffAtMonthEnd: usedStart,
        nearNextRange: anchor,
        billUnpaid: usedStart,
        billPaid: usedStart,
        billNoPayer: usedStart,
        graceOverdue: usedStart,
        graceWaiting: usedStart,
        graceLocked: usedStart,
        graceNothingToLock: usedStart,
        courtesy: usedStart,
        billWaived: usedStart,
        billInvoices: usedStart,
      };

      await purgeBillingStates({ db });
      const passwordHash = await hashPassword(SEED_PERSONA_PASSWORD);
      const churches = {} as BillingStatesRecipeResult['churches'];
      for (const key of Object.keys(
        BILLING_STATES_BLUEPRINT,
      ) as BillingStateKey[]) {
        const blueprint = BILLING_STATES_BLUEPRINT[key];
        const { church, adminInvitationId } = await buildProvisionedChurch({
          db,
          ...blueprint.church,
          adminEmail: blueprint.owner.email,
          trialStartDay: trialStartOf[key],
        });
        const owner = await buildAuthenticatableUser({
          db,
          id: blueprint.owner.userId,
          name: blueprint.owner.name,
          email: blueprint.owner.email,
          passwordHash,
        });
        await redeemChurchInvitation({
          db,
          invitationId: adminInvitationId,
          userId: owner.id,
          churchMembershipId: blueprint.owner.churchMembershipId,
        });
        churches[key] = {
          church: { id: church.id, slug: church.slug },
          owner: {
            userId: owner.id,
            email: owner.email,
            password: SEED_PERSONA_PASSWORD,
          },
        };
      }

      const { turningOffAtMonthEnd, nearNextRange } = churches;
      await waitForMonthEnd({
        db,
        churchId: turningOffAtMonthEnd.church.id,
        ownerId: turningOffAtMonthEnd.owner.userId,
        anchor,
        trialStartDay: usedStart,
      });
      // This month's highest at the approaching notice's line: 135 of 150.
      const firstUpTo = MEMBER_RANGES[0]?.upTo ?? 0;
      await db.insert(memberCount).values({
        churchId: nearNextRange.church.id,
        month: toDateColumn({ day: firstOfMonth({ day: anchor }) }),
        highestCount: Math.ceil(firstUpTo * rangeApproachingRatio),
        countedAt: toDate({ instant: midnightOf(anchor) }),
      });

      for (const key of Object.keys(BILLING_STATES_BILLS) as Array<
        keyof typeof BILLING_STATES_BILLS
      >) {
        const { id, status } = BILLING_STATES_BILLS[key];
        const month = firstOfMonth({ day: anchor });
        // Issued on the base date, so its due day (9 days on) is never past on load.
        await insertSeedBill({
          db,
          churchId: churches[key].church.id,
          churchName: BILLING_STATES_BLUEPRINT[key].church.name,
          anchor,
          seedBill: {
            id,
            status,
            hasPayer: key !== 'billNoPayer',
            month,
            issuedOn: anchor,
            dueOn: billDueDayOf({ month, issuedOn: anchor }),
          },
        });
      }

      for (const key of Object.keys(BILLING_STATES_LATE_BILLS) as Array<
        keyof typeof BILLING_STATES_LATE_BILLS
      >) {
        await seedLateBill({
          db,
          key,
          churchId: churches[key].church.id,
          churchName: BILLING_STATES_BLUEPRINT[key].church.name,
          anchor,
        });
      }

      const { graceWaiting, graceLocked, graceNothingToLock } = churches;
      const waitingSince = toDate({ instant: now() });
      await db
        .update(churchModule)
        .set({
          lockRequestedAt: waitingSince,
          lockLatestAt: toDate({
            instant: addMinutes({
              instant: now(),
              minutes: LOCK_WAIT_CAP_MINUTES,
            }),
          }),
        })
        .where(schedulingModuleOf({ churchId: graceWaiting.church.id }));
      await seedRunningBlock({
        db,
        churchId: graceWaiting.church.id,
        anchor,
      });
      const lockedDay = addCalendarDays({
        day: daysBefore(BILLING_STATES_LATE_BILLS.graceLocked.dueDaysAgo),
        days: GRACE_DAYS,
      });
      await db
        .update(churchModule)
        .set({ lockedSince: toDate({ instant: midnightOf(lockedDay) }) })
        .where(schedulingModuleOf({ churchId: graceLocked.church.id }));
      await db
        .update(churchModule)
        .set({
          isOn: false,
          changedAt: toDate({ instant: midnightOf(anchor) }),
        })
        .where(schedulingModuleOf({ churchId: graceNothingToLock.church.id }));

      // Scheduling off, so Módulos shows what turning it on would cost.
      await db.insert(courtesyPeriod).values({
        churchId: churches.courtesy.church.id,
        startedAt: toDate({ instant: midnightOf(usedStart) }),
        until: toDateColumn({
          day: addCalendarDays({
            day: anchor,
            days: BILLING_STATES_COURTESY_DAYS_LEFT,
          }),
        }),
        endingNoticeSentAt: toDate({ instant: midnightOf(anchor) }),
      });
      await db
        .update(churchModule)
        .set({
          isOn: false,
          changedAt: toDate({ instant: midnightOf(anchor) }),
        })
        .where(schedulingModuleOf({ churchId: churches.courtesy.church.id }));
      await settleMonth({
        db,
        churchId: churches.courtesy.church.id,
        month: firstOfMonth({ day: anchor }),
      });

      const lastMonth = addCalendarMonths({
        day: firstOfMonth({ day: anchor }),
        months: -1,
      });
      await insertSeedBill({
        db,
        churchId: churches.billWaived.church.id,
        churchName: BILLING_STATES_BLUEPRINT.billWaived.church.name,
        anchor,
        seedBill: {
          id: BILLING_STATES_WAIVED_BILL.id,
          status: 'forgiven',
          hasPayer: true,
          month: lastMonth,
          issuedOn: lastMonth,
          dueOn: billDueDayOf({ month: lastMonth, issuedOn: lastMonth }),
        },
      });
      await settleMonth({
        db,
        churchId: churches.billWaived.church.id,
        month: firstOfMonth({ day: anchor }),
      });

      await seedInvoicedBills({
        db,
        churchId: churches.billInvoices.church.id,
        churchName: BILLING_STATES_BLUEPRINT.billInvoices.church.name,
        anchor,
      });

      return { churches };
    },
  };
}
