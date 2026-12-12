import type { Page } from '@playwright/test';
import { PASSWORD } from './access';
import { ministryId } from './invitations';
import { addToMinistry, waitForOutbox } from './scheduling';
import { act, type Step, type StepContext } from '@/journey';
import { renderDay } from '@/side';

/**
 * Schedules state the J5 journeys build over the API (#1564): Cycles,
 * preparations, asks, answers and placements, on the journey's fresh copy.
 * Setup that needs a ChurchAdmin signs in as one first.
 */

export { ministryId };

/** A Cycle of Igreja Semente, by name. */
export async function cycleId({ query }: StepContext, name: string) {
  const rows = await query(
    `select c.id from cycle c join organization o on o.id = c.church_id
     where o.slug = 'igreja-semente' and c.name = $1`,
    [name],
  );
  const id = rows[0]?.id as string | undefined;
  if (!id) throw new Error(`no Cycle "${name}"`);
  return id;
}

/** The app path of a Schedule's Horários (or, with `assign`, its board). */
export async function schedulePath(
  context: StepContext,
  input: { ministry: string; cycle: string; screen?: 'prepare' | 'assign' },
) {
  const base = `/app/schedules/${await ministryId(context, input.ministry)}/${await cycleId(context, input.cycle)}`;
  return input.screen === 'assign' ? `${base}/assign` : base;
}

/** Opens a Schedule's Horários or board and waits for its title. */
export async function openSchedule(
  context: StepContext,
  input: { ministry: string; cycle: string; screen?: 'prepare' | 'assign' },
) {
  await context.open(await schedulePath(context, input));
  await context.page
    .getByRole('heading', { level: 1, name: new RegExp(input.cycle) })
    .waitFor();
}

/** Signs the page in as any seed user, with a Church active. */
export async function signInAsUser(
  context: StepContext,
  email: string,
  church = 'igreja-semente',
) {
  await context.page.context().clearCookies();
  await context.api({
    method: 'POST',
    path: '/api/auth/sign-in/email',
    body: { email, password: PASSWORD },
  });
  const rows = await context.query(
    'select id from organization where slug = $1',
    [church],
  );
  await context.api({
    method: 'POST',
    path: '/api/v1/active-church/select',
    body: { churchId: rows[0]?.id },
  });
}

/**
 * Creates "Dezembro 2026" (today to the day before the next Cycle), fills it
 * from every Event template and sends it: a Cycle containing today, each
 * Ministry's Schedule "A preparar". Needs a ChurchAdmin signed in.
 */
export async function sendCurrentCycle(context: StepContext) {
  const today = renderDay();
  const next = await context.query(
    `select to_char(min(c.start_date) - 1, 'YYYY-MM-DD') as day from cycle c
     join organization o on o.id = c.church_id
     where o.slug = 'igreja-semente' and c.start_date > $1::date`,
    [today],
  );
  const created = await context.api({
    method: 'POST',
    path: '/api/v1/admin/cycles',
    body: {
      name: CURRENT_CYCLE,
      startDate: today,
      endDate: next[0]?.day as string,
    },
  });
  const id = created.id as string;
  const templates = await context.query(
    `select t.id from event_template t join organization o on o.id = t.church_id
     where o.slug = 'igreja-semente'`,
  );
  await context.api({
    method: 'POST',
    path: `/api/v1/admin/cycles/${id}/apply-templates`,
    body: { templateIds: templates.map((row) => row.id) },
  });
  await context.api({
    method: 'POST',
    path: `/api/v1/admin/cycles/${id}/send`,
  });
  // Leaders hear of it through the outbox a moment later: let the bells settle.
  await waitForOutbox(context);
  return id;
}

export const CURRENT_CYCLE = 'Dezembro 2026';

/** Waits until a toast is gone, so the capture holds no timer. */
export async function toastGone(page: Page, text: string | RegExp) {
  await page
    .getByText(text)
    .first()
    .waitFor({ state: 'detached', timeout: 30_000 });
}

/** Applies the automatic proposal to a Schedule: every addition it suggests. */
export async function fillSchedule(
  context: StepContext,
  input: { ministry: string; cycle: string },
) {
  const ministry = await ministryId(context, input.ministry);
  const path = `/api/v1/assign/cycles/${await cycleId(context, input.cycle)}/assignment-proposal`;
  const proposal = await context.api({
    method: 'GET',
    path: `${path}?ministryId=${ministry}`,
  });
  const additions = (
    proposal.additions as { volunteerId: string; shiftRequirementId: string }[]
  ).map(({ volunteerId, shiftRequirementId }) => ({
    volunteerId,
    shiftRequirementId,
  }));
  await context.api({
    method: 'POST',
    path: `${path}/apply?ministryId=${ministry}`,
    body: {
      reviewToken: proposal.reviewToken,
      applicationKey: crypto.randomUUID(),
      additions,
      excludedAdditions: [],
    },
  });
}

/**
 * Setup helpers that make the app tell someone (a bell, an e-mail) wait for
 * the outbox to send it, so both sides capture the same unread count.
 */

/** Publishes a Schedule, also below full. */
export async function publishSchedule(
  context: StepContext,
  input: { ministry: string; cycle: string },
) {
  const ministry = await ministryId(context, input.ministry);
  await context.api({
    method: 'POST',
    path: `/api/v1/assign/cycles/${await cycleId(context, input.cycle)}/publish?ministryId=${ministry}`,
    body: { confirmBelowFull: true },
  });
  await waitForOutbox(context);
}

/** Asks a Schedule's Volunteers for their availability. */
export async function askAvailability(
  context: StepContext,
  input: { ministry: string; cycle: string; answerBy?: string },
) {
  await context.api({
    method: 'POST',
    path: `/api/v1/prepare/cycles/${await cycleId(context, input.cycle)}/ask-availability`,
    body: {
      ministryId: await ministryId(context, input.ministry),
      ...(input.answerBy ? { answerBy: input.answerBy } : {}),
    },
  });
  await waitForOutbox(context);
}

/** Someone's active Ministry Membership (and Church Member id), by e-mail. */
export async function membershipOf(
  { query }: StepContext,
  input: { email: string; ministry: string },
) {
  const rows = await query(
    `select mm.id, m.id as member_id from ministry_membership mm
     join volunteer v on v.id = mm.volunteer_id join "user" u on u.id = v.user_id
     join ministry mi on mi.id = mm.ministry_id
     join member m on m.user_id = u.id and m.organization_id = mi.church_id
     where u.email = $1 and mi.name = $2 and mm.status = 'active'
       and mi.church_id = (select id from organization where slug = 'igreja-semente')`,
    [input.email, input.ministry],
  );
  const row = rows[0];
  if (!row)
    throw new Error(`${input.email} does not serve in ${input.ministry}`);
  return { id: row.id as string, memberId: row.member_id as string };
}

/** Changes someone's Ministry Access Level (a ChurchAdmin signed in). */
export async function setMinistryAccess(
  context: StepContext,
  input: { email: string; ministry: string; level: 'leader' | 'volunteer' },
) {
  const { id, memberId } = await membershipOf(context, input);
  await context.api({
    method: 'PATCH',
    path: `/api/v1/people/${memberId}/ministry-memberships/${id}/access`,
    body: { accessLevel: input.level },
  });
  await waitForOutbox(context);
}

/** Ends someone's Ministry Membership (a ChurchAdmin signed in). */
export async function removeFromMinistry(
  context: StepContext,
  input: { email: string; ministry: string },
) {
  const { id, memberId } = await membershipOf(context, input);
  await context.api({
    method: 'DELETE',
    path: `/api/v1/people/${memberId}/ministry-memberships/${id}`,
    body: {},
  });
  await waitForOutbox(context);
}

/** E-mails of a Ministry's active members, by name. */
export async function memberEmails(
  { query }: StepContext,
  input: { ministry: string; level?: 'leader' | 'volunteer' },
) {
  const rows = await query(
    `select u.email from ministry_membership mm
     join volunteer v on v.id = mm.volunteer_id join "user" u on u.id = v.user_id
     join ministry mi on mi.id = mm.ministry_id
     where mi.name = $1 and mm.status = 'active' and ($2::text is null or mm.ministry_access_level::text = $2)
       and mi.church_id = (select id from organization where slug = 'igreja-semente')
     order by u.name, u.email`,
    [input.ministry, input.level ?? null],
  );
  return rows.map((row) => row.email as string);
}

/** The signed-in person's availability request of a Ministry and Cycle, with its Shifts. */
export async function ownCheck(
  context: StepContext,
  input: { ministry: string; cycle: string },
) {
  const list = (await context.api({
    method: 'GET',
    path: '/api/v1/volunteer/availability-checks',
  })) as unknown as Record<string, unknown>;
  const items = (list.items ?? list.checks ?? list) as Record<
    string,
    unknown
  >[];
  const found = items.find(
    (item) =>
      JSON.stringify(item).includes(input.ministry) &&
      JSON.stringify(item).includes(input.cycle),
  );
  if (!found)
    throw new Error(
      `no availability request for ${input.ministry} ${input.cycle}`,
    );
  return found.id as string;
}

/** Answers an availability request, unavailable for the given Shifts. */
export async function answerCheck(
  context: StepContext,
  input: { checkId: string; unavailableShiftIds: string[] },
) {
  await context.api({
    method: 'PUT',
    path: `/api/v1/volunteer/availability-checks/${input.checkId}/answer`,
    body: { shiftIds: input.unavailableShiftIds },
  });
  await waitForOutbox(context);
}

/** Active Assignments of a Schedule in start order, with who holds them. */
export async function assignmentsOf(
  { query }: StepContext,
  input: { ministry: string; cycle: string },
) {
  const rows = await query(
    `select a.id, a.shift_id, u.email from assignment a
     join volunteer v on v.id = a.volunteer_id join "user" u on u.id = v.user_id
     join shift sh on sh.id = a.shift_id
     join ministry_participation p on p.id = a.participation_id
     join ministry mi on mi.id = p.ministry_id
     join event e on e.id = p.event_id join cycle c on c.id = e.cycle_id
     where mi.name = $1 and c.name = $2
       and mi.church_id = (select id from organization where slug = 'igreja-semente')
     order by sh.start_time, u.email, a.id`,
    [input.ministry, input.cycle],
  );
  return rows.map((row) => ({
    id: row.id as string,
    shiftId: row.shift_id as string,
    email: row.email as string,
  }));
}

/** Takes the earliest placed Volunteer off a Schedule. */
export async function removeFirstAssignment(
  context: StepContext,
  input: { ministry: string; cycle: string },
) {
  const [first] = await assignmentsOf(context, input);
  if (!first) throw new Error('no Assignment to remove');
  await context.api({
    method: 'DELETE',
    path: `/api/v1/assign/assignments/${first.id}`,
  });
  return first;
}

/**
 * The earliest placed Volunteer answers again, unavailable for every Shift
 * they hold (a mark after being assigned). Leaves that Volunteer signed in.
 */
export async function markAssignedUnavailable(
  context: StepContext,
  input: { ministry: string; cycle: string },
) {
  const assignments = await assignmentsOf(context, input);
  const email = assignments[0]?.email;
  if (!email) throw new Error('nobody is placed');
  await signInAsUser(context, email);
  const checkId = await ownCheck(context, input);
  await answerCheck(context, {
    checkId,
    unavailableShiftIds: assignments
      .filter((assignment) => assignment.email === email)
      .map(({ shiftId }) => shiftId),
  });
  return email;
}

/**
 * The sides are served over plain http on a non-local host, which is no
 * secure context, so the browser leaves out `crypto.randomUUID` (production
 * runs on https). Screens that make ids with it (manual Shifts) get it back
 * before the next page load.
 */
export async function restoreRandomUuid(page: Page) {
  await page.addInitScript(() => {
    if (typeof crypto.randomUUID === 'function') return;
    Object.defineProperty(crypto, 'randomUUID', {
      value: () => {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
        bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
        const hex = [...bytes]
          .map((byte) => byte.toString(16).padStart(2, '0'))
          .join('');
        return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
      },
    });
  });
}

const OWNER = 'helena.duarte@igreja-semente.test';

/**
 * A ChurchAdmin lists Ciclos, which marks every ended Cycle ended (Novembro
 * 2026), as the product does. The baseline's poller also marks it when the
 * server starts, in the background: journeys that show an ended Cycle mark it
 * first so no capture races that start. Leaves the persona signed in again.
 */
export function markEndedCycles(persona: string): Step {
  return act('a ChurchAdmin opens Ciclos', async (context) => {
    await signInAsUser(context, OWNER);
    await context.api({ method: 'GET', path: '/api/v1/admin/cycles' });
    await context.page.context().clearCookies();
    if (persona !== 'signed-out') await context.signIn(persona);
  });
}

/**
 * Places only the proposal's first suggestion, through the one-Shift route.
 * A board lists a Role's people by placement time, and a whole proposal lands
 * at once, so boards that show names place them one by one.
 */
export async function placeFirstSuggestion(
  context: StepContext,
  input: { ministry: string; cycle: string },
) {
  const ministry = await ministryId(context, input.ministry);
  const proposal = await context.api({
    method: 'GET',
    path: `/api/v1/assign/cycles/${await cycleId(context, input.cycle)}/assignment-proposal?ministryId=${ministry}`,
  });
  const [first] = proposal.additions as {
    volunteerId: string;
    shiftRequirementId: string;
  }[];
  if (!first) throw new Error('the proposal suggests nobody');
  const rows = await context.query(
    'select shift_id from shift_requirement where id = $1',
    [first.shiftRequirementId],
  );
  await context.api({
    method: 'POST',
    path: `/api/v1/assign/shifts/${rows[0]?.shift_id}/assignments`,
    body: {
      volunteerId: first.volunteerId,
      shiftRequirementId: first.shiftRequirementId,
    },
  });
}

/** Adds someone to a Ministry (they are told, and asked if it is asking). */
export async function addMember(
  context: StepContext,
  input: Parameters<typeof addToMinistry>[1],
) {
  await addToMinistry(context, input);
  await waitForOutbox(context);
}
