import {
  addCalendarDays,
  addMilliseconds,
  type CalendarDay,
  compareInstants,
  now,
} from '@church/time';
import { emailOf } from './access';
import { ministryId, roleIds } from './invitations';
import type { StepContext } from '@/journey';
import { renderDay } from '@/side';

/**
 * Scheduling state a journey builds over the API (#1564), as Igreja
 * Semente's owner: the caller signs in as `church-owner` first.
 */

const FOCUS_CYCLE = 'Fevereiro 2027';

async function cycleId({ query }: StepContext, name = FOCUS_CYCLE) {
  const rows = await query(
    `select c.id from cycle c join organization o on o.id = c.church_id
     where o.slug = 'igreja-semente' and c.name = $1`,
    [name],
  );
  const id = rows[0]?.id as string | undefined;
  if (!id) throw new Error(`no Cycle "${name}"`);
  return id;
}

/** Applies the automatic proposal, filling every open place of a Ministry's focus Schedule. */
export async function fillFocusSchedule(
  context: StepContext,
  ministry: string,
) {
  const cycle = await cycleId(context);
  const id = await ministryId(context, ministry);
  const path = `/api/v1/assign/cycles/${cycle}/assignment-proposal`;
  const proposal = await context.api({
    method: 'GET',
    path: `${path}?ministryId=${id}`,
  });
  const additions = proposal.additions as {
    volunteerId: string;
    shiftRequirementId: string;
  }[];
  await context.api({
    method: 'POST',
    path: `${path}/apply?ministryId=${id}`,
    body: {
      reviewToken: proposal.reviewToken,
      applicationKey: crypto.randomUUID(),
      excludedAdditions: [],
      additions: additions.map(({ volunteerId, shiftRequirementId }) => ({
        volunteerId,
        shiftRequirementId,
      })),
    },
  });
}

/** `YYYY-MM-DD` in the Church's time zone, `days` from today. */
export function dayFromToday(days: number): string {
  return addCalendarDays({ day: renderDay() as CalendarDay, days });
}

/** Sets a Ministry's availability Deadline on the focus Cycle. */
export async function setDeadline(
  context: StepContext,
  input: { ministry: string; answerBy: string },
) {
  await context.api({
    method: 'PUT',
    path: `/api/v1/prepare/cycles/${await cycleId(context)}/availability-deadline`,
    body: {
      ministryId: await ministryId(context, input.ministry),
      answerBy: input.answerBy,
    },
  });
}

/** A Church Member's id in Igreja Semente, by e-mail. */
export async function memberIdOf({ query }: StepContext, email: string) {
  const rows = await query(
    `select m.id from member m join "user" u on u.id = m.user_id
     join organization o on o.id = m.organization_id
     where u.email = $1 and o.slug = 'igreja-semente'`,
    [email],
  );
  const id = rows[0]?.id as string | undefined;
  if (!id) throw new Error(`${email} is not in Igreja Semente`);
  return id;
}

/** Adds a member to a Ministry at once (as "Adicionar pessoa" does). */
export async function addToMinistry(
  context: StepContext,
  input: {
    email: string;
    ministry: string;
    level?: 'leader' | 'volunteer';
    roles: string[];
  },
) {
  const ministry = await ministryId(context, input.ministry);
  await context.api({
    method: 'POST',
    path: `/api/v1/ministries/${ministry}/members`,
    body: {
      memberId: await memberIdOf(context, input.email),
      ministryAccessLevel: input.level ?? 'volunteer',
      roleIds: await roleIds(context, ministry, input.roles),
    },
  });
}

export const personaEmail = emailOf;

/**
 * Waits until the server has sent every message due now (bell notifications
 * go out through the outbox a few seconds later), so both sides capture the
 * same bell. Messages held by an undo window count once it ends.
 */
export async function waitForOutbox({ query }: StepContext) {
  const deadline = addMilliseconds({ instant: now(), milliseconds: 90_000 });
  for (;;) {
    const rows = await query(
      `select count(*)::int as waiting from outbox_message
       where status in ('pending', 'processing')
         and coalesce(scheduled_for, created_at) <= now() + interval '15 seconds'`,
    );
    if (rows[0]?.waiting === 0) return;
    if (compareInstants({ left: now(), right: deadline }) > 0) {
      throw new Error('outbox never drained');
    }
    await Bun.sleep(1_000);
  }
}

/** Publishes a Ministry's focus Schedule (once it is filled). */
export async function publishFocusSchedule(
  context: StepContext,
  ministry: string,
) {
  const id = await ministryId(context, ministry);
  await context.api({
    method: 'POST',
    path: `/api/v1/assign/cycles/${await cycleId(context)}/publish?ministryId=${id}`,
    body: { confirmBelowFull: false },
  });
}

/** Closes every open Swap request of a Ministry as kept (Ministry leaders and admins may). */
export async function keepOpenSwapRequests(
  context: StepContext,
  ministry: string,
) {
  const id = await ministryId(context, ministry);
  const rows = await context.query(
    `select s.id from swap_request s join assignment a on a.id = s.assignment_id
     join shift sh on sh.id = a.shift_id
     join ministry_participation p on p.id = sh.participation_id
     where s.status = 'open' and p.ministry_id = $1`,
    [id],
  );
  for (const row of rows) {
    await context.api({
      method: 'POST',
      path: `/api/v1/ministries/${id}/swap-requests/${row.id}/keep`,
      body: {},
    });
  }
}
