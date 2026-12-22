import { appConfig } from '@church/app-config';
import { churchModule, memberCount, organization, user } from '@church/db';
import {
  addCalendarDays,
  addMilliseconds,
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
import { BILLING_STATES_BLUEPRINT } from '../blueprints/billing-states';
import { SEED_PERSONA_PASSWORD } from '../blueprints/credentials';
import {
  buildProvisionedChurch,
  redeemChurchInvitation,
} from '../builders/church';
import { buildAuthenticatableUser } from '../builders/identity';
import type {
  SeededChurchSummary,
  SeedRecipe,
  SeedRecipeLoadInput,
  SeedWriter,
} from '../recipe';
import type { SeededPersona } from './minimal-church';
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

const HOUR_MS = 60 * 60 * 1000;
const { trialDays, rangeApproachingRatio } = appConfig.billing;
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
  const latestAt = addMilliseconds({
    instant: appliesNotBefore,
    milliseconds: appConfig.moduleTurnOff.defaultMaxWaitHours * HOUR_MS,
  });
  await db
    .update(churchModule)
    .set({
      offRequestedAt: toDate({ instant: at }),
      offAppliesNotBefore: toDate({ instant: appliesNotBefore }),
      offLatestAt: toDate({ instant: latestAt }),
      offRequestedById: ownerId,
    })
    .where(
      and(
        eq(churchModule.churchId, churchId),
        eq(churchModule.module, 'scheduling'),
      ),
    );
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

      return { churches };
    },
  };
}
