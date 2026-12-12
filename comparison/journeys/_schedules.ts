import path from 'node:path';
import type { Page } from '@playwright/test';
import type { ApiInit, StepContext } from '@/journey';
import { screensPersonas, seedPassword } from '@/screens-personas';

/**
 * Schedule state for the schedules journeys (#1564): ids read from the
 * journey's database, setup through the side's API. Igreja Semente's seed has
 * three Cycles: the past month (sent, every Schedule published), the next
 * month (Kids published, with open Swap requests) and the month after (every
 * Schedule asking for availability, all answered).
 */

type Ctx = Pick<StepContext, 'query' | 'api'>;
type ApiMethod = NonNullable<ApiInit['method']>;

/** `ctx.api` that throws unless the answer is 2xx; returns its JSON. */
export async function callApi(
  ctx: Pick<StepContext, 'api'>,
  input: { method: ApiMethod; path: string; body?: unknown },
): Promise<Record<string, unknown>> {
  const response = await ctx.api(input.path, {
    method: input.method,
    data: input.body,
  });
  const text = await response.text();
  if (!response.ok()) {
    throw new Error(
      `${input.method} ${input.path}: ${response.status()} ${text.slice(0, 300)}`,
    );
  }
  return text ? JSON.parse(text) : {};
}

async function one(ctx: Ctx, text: string, values: unknown[] = []) {
  const [row] = await ctx.query(text, values);
  if (!row) throw new Error(`no row for: ${text.replace(/\s+/g, ' ')}`);
  return row;
}

export async function ministryId(ctx: Ctx, name = 'Kids') {
  const row = await one(
    ctx,
    `select m.id from ministry m join organization o on o.id = m.church_id
     where o.slug = 'igreja-semente' and m.name = $1`,
    [name],
  );
  return row.id as string;
}

/** The seed's Cycles, by what Kids' Schedule holds in them. */
export type SeedCycle = 'past' | 'published' | 'asking' | 'journey';

export async function cycleId(ctx: Ctx, which: SeedCycle) {
  const where = {
    past: 'c.end_date < current_date',
    published: `c.end_date >= current_date and p.state = 'published' and c.name <> 'Ciclo da jornada'`,
    asking: `p.state = 'availability_requested' and c.name <> 'Ciclo da jornada'`,
    journey: `c.name = 'Ciclo da jornada'`,
  }[which];
  const row = await one(
    ctx,
    `select distinct c.id, c.start_date from cycle c
     join organization o on o.id = c.church_id
     left join event e on e.cycle_id = c.id
     left join ministry_participation p on p.event_id = e.id
       and p.ministry_id = (select id from ministry where name = 'Kids' and church_id = o.id)
     where o.slug = 'igreja-semente' and ${where}
     order by c.start_date desc limit 1`,
  );
  return row.id as string;
}

export interface BoardInput {
  ministry?: string;
  cycle: SeedCycle | { id: string };
}

async function idOf(ctx: Ctx, cycle: BoardInput['cycle']) {
  return typeof cycle === 'string' ? cycleId(ctx, cycle) : cycle.id;
}

/** The Schedule page of a Ministry's Cycle: `/app/schedules/<ministry>/<cycle>`. */
export async function schedulePath(ctx: Ctx, input: BoardInput) {
  return `/app/schedules/${await ministryId(ctx, input.ministry)}/${await idOf(ctx, input.cycle)}`;
}

export async function boardPath(ctx: Ctx, input: BoardInput) {
  return `${await schedulePath(ctx, input)}/assign`;
}

/** Waits until the board has loaded (its Cycle heading shows). */
export async function boardLoaded(page: Page) {
  // A big board (Kids: 151 people) takes a while on a loaded machine.
  await page.getByRole('heading', { level: 1 }).waitFor({ timeout: 60_000 });
  await page
    .getByRole('navigation', { name: 'Telas da escala' })
    .waitFor({ timeout: 60_000 });
}

/** Opens a Schedule board and waits for it. */
export async function openBoard(ctx: StepContext, input: BoardInput) {
  await ctx.open(await boardPath(ctx, input));
  await boardLoaded(ctx.page);
}

/** Waits for a toast with this text to show, then to go (it closes on a timer). */
export async function toastCame(page: Page, text: string | RegExp) {
  const toast = page
    .locator('[data-sonner-toast]')
    .filter({ hasText: text })
    .first();
  await toast.waitFor();
  return toast;
}

export async function toastGone(page: Page, text: string | RegExp) {
  await page
    .locator('[data-sonner-toast]')
    .filter({ hasText: text })
    .first()
    .waitFor({ state: 'detached', timeout: 30_000 });
}

/**
 * As a ChurchAdmin: creates a Cycle, fills it from every Event template and
 * sends it, so each serving Ministry's Schedule is preparing. `month` is
 * 'current' (it holds today: its first days have started) or 'next-free' (the
 * month after the seed's last Cycle).
 */
export async function sentCycle(
  ctx: Ctx,
  input: {
    month: 'current' | 'next-free';
    templates?: boolean;
    send?: boolean;
  },
) {
  // The month holding today in the Church's zone, or the one after the last Cycle.
  const first =
    input.month === 'current'
      ? `date_trunc('month', now() at time zone 'America/Sao_Paulo')`
      : `(select date_trunc('month', max(c.start_date)) + interval '1 month' from cycle c
          join organization o on o.id = c.church_id where o.slug = 'igreja-semente')`;
  const range = await one(
    ctx,
    `select to_char(f, 'YYYY-MM-DD') as "startDate",
            to_char(f + interval '1 month' - interval '1 day', 'YYYY-MM-DD') as "endDate"
     from (select ${first} as f) as month`,
  );
  const cycle = await callApi(ctx, {
    method: 'POST',
    path: '/api/v1/admin/cycles',
    body: { name: 'Ciclo da jornada', ...range },
  });
  const id = cycle.id as string;
  if (input.templates ?? true) {
    const { templates } = (await callApi(ctx, {
      method: 'GET',
      path: '/api/v1/admin/event-templates',
    })) as { templates: { id: string }[] };
    await callApi(ctx, {
      method: 'POST',
      path: `/api/v1/admin/cycles/${id}/apply-templates`,
      body: { templateIds: templates.map((template) => template.id) },
    });
  }
  if (input.send ?? true) {
    await callApi(ctx, {
      method: 'POST',
      path: `/api/v1/admin/cycles/${id}/send`,
    });
  }
}

/** Asks a Ministry's Schedule for availability (as its leader or a ChurchAdmin). */
export async function askAvailability(
  ctx: Ctx,
  input: { cycle: BoardInput['cycle']; ministry?: string },
) {
  await callApi(ctx, {
    method: 'POST',
    path: `/api/v1/prepare/cycles/${await idOf(ctx, input.cycle)}/ask-availability`,
    body: { ministryId: await ministryId(ctx, input.ministry) },
  });
}

/** Applies the whole suggestion to a Schedule (as "Sugerir escalas" does). */
export async function applySuggestion(
  ctx: Ctx,
  input: { cycle: BoardInput['cycle']; ministry?: string; keep?: number },
) {
  const ministry = await ministryId(ctx, input.ministry);
  const path = `/api/v1/assign/cycles/${await idOf(ctx, input.cycle)}/assignment-proposal`;
  const proposal = (await callApi(ctx, {
    method: 'GET',
    path: `${path}?ministryId=${ministry}`,
  })) as {
    reviewToken: string;
    additions: { volunteerId: string; shiftRequirementId: string }[];
  };
  const picks = proposal.additions.map(
    ({ volunteerId, shiftRequirementId }) => ({
      volunteerId,
      shiftRequirementId,
    }),
  );
  const kept = picks.slice(0, input.keep ?? picks.length);
  await callApi(ctx, {
    method: 'POST',
    path: `${path}/apply?ministryId=${ministry}`,
    body: {
      reviewToken: proposal.reviewToken,
      applicationKey: crypto.randomUUID(),
      additions: kept,
      excludedAdditions: picks.slice(kept.length),
    },
  });
}

/** Publishes a Schedule, below full if need be. */
export async function publish(
  ctx: Ctx,
  input: { cycle: BoardInput['cycle']; ministry?: string },
) {
  await callApi(ctx, {
    method: 'POST',
    path: `/api/v1/assign/cycles/${await idOf(ctx, input.cycle)}/publish?ministryId=${await ministryId(ctx, input.ministry)}`,
    body: { confirmBelowFull: true },
  });
}

/** A seed person's Volunteer id in Igreja Semente, by name. */
export async function volunteerId(ctx: Ctx, name: string) {
  const row = await one(
    ctx,
    `select v.id from volunteer v join "user" u on u.id = v.user_id
     join organization o on o.id = v.church_id
     where o.slug = 'igreja-semente' and u.name = $1 and v.left_at is null`,
    [name],
  );
  return row.id as string;
}

/** The seed persona password, from this checkout (both sides seed the same). */
const PASSWORD = seedPassword(path.join(import.meta.dir, '..', '..'));

export function emailOf(persona: string) {
  const found = screensPersonas().find(({ key }) => key === persona);
  if (!found || found.kind !== 'signed-in') {
    throw new Error(`no seed user for persona "${persona}"`);
  }
  return found.email;
}

/** Fills and sends the sign-in form on screen; the caller waits for where it leads. */
export async function signInThroughForm(page: Page, email: string) {
  await page.getByRole('textbox', { name: 'E-mail' }).fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}

/** The earliest place for a Role in a Sector of a Ministry's Schedule. */
export async function firstPlace(
  ctx: Ctx,
  input: BoardInput & { role: string; sector: string; skip?: number },
) {
  const row = await one(
    ctx,
    `select r.id, r.shift_id from shift_requirement r
     join shift s on s.id = r.shift_id
     join ministry_participation p on p.id = r.participation_id
     join event e on e.id = p.event_id
     join role ro on ro.id = r.role_id join sector se on se.id = r.sector_id
     where p.ministry_id = $1 and e.cycle_id = $2 and ro.name = $3 and se.name = $4
       and s.start_time > now() and e.status <> 'cancelled'
     order by s.start_time, r.id offset $5 limit 1`,
    [
      await ministryId(ctx, input.ministry),
      await idOf(ctx, input.cycle),
      input.role,
      input.sector,
      input.skip ?? 0,
    ],
  );
  return { id: row.id as string, shiftId: row.shift_id as string };
}

/** Places a person in the earliest place for a Role in a Sector (as "Adicionar" does). */
export async function place(
  ctx: Ctx,
  input: BoardInput & {
    role: string;
    sector: string;
    name: string;
    skip?: number;
  },
) {
  const target = await firstPlace(ctx, input);
  await callApi(ctx, {
    method: 'POST',
    path: `/api/v1/assign/shifts/${target.shiftId}/assignments`,
    body: {
      volunteerId: await volunteerId(ctx, input.name),
      shiftRequirementId: target.id,
    },
  });
}

/** Someone qualified for Kids' Auxiliar who said they cannot serve the earliest Kids Shift. */
export async function unavailableForFirstShift(ctx: Ctx) {
  const { shiftId } = await firstPlace(ctx, {
    cycle: 'asking',
    role: 'Auxiliar',
    sector: 'Kids',
  });
  const row = await one(
    ctx,
    `select u.name from unavailable_shift us
     join availability_check c on c.id = us.availability_check_id
     join ministry_membership mm on mm.id = c.ministry_membership_id
     join volunteer v on v.id = mm.volunteer_id join "user" u on u.id = v.user_id
     join ministry_membership_role mr on mr.ministry_membership_id = mm.id
     join role r on r.id = mr.role_id
     where us.shift_id = $1 and r.name = 'Auxiliar' and mm.ministry_access_level = 'volunteer'
     order by u.name limit 1`,
    [shiftId],
  );
  return row.name as string;
}

/**
 * As a ChurchAdmin: makes a Ministry's Wednesday service need one person in a
 * Role (created unless the Ministry has it), in its first Sector (created if
 * it has none), so a Cycle sent next holds that place.
 */
export async function needRole(
  ctx: Ctx,
  input: { ministry: string; role: string },
) {
  const id = await ministryId(ctx, input.ministry);
  const existingRole = await ctx.query(
    'select id from role where ministry_id = $1 and name = $2',
    [id, input.role],
  );
  const roleId =
    (existingRole[0]?.id as string | undefined) ??
    ((
      await callApi(ctx, {
        method: 'POST',
        path: `/api/v1/ministries/${id}/roles`,
        body: { name: input.role },
      })
    ).id as string);
  const existingSector = await ctx.query(
    'select id from sector where ministry_id = $1 order by name limit 1',
    [id],
  );
  const sectorId =
    (existingSector[0]?.id as string | undefined) ??
    ((
      await callApi(ctx, {
        method: 'POST',
        path: `/api/v1/ministries/${id}/sectors/`,
        body: { name: 'Geral' },
      })
    ).id as string);
  const block = await one(
    ctx,
    `select t.id from template_time_block t join event_template et on et.id = t.template_id
     join organization o on o.id = et.church_id
     where o.slug = 'igreja-semente' and t.label = 'Culto 20:00' limit 1`,
  );
  const current = await ctx.query(
    'select headcounts from usual_setup where ministry_id = $1 and source_template_time_block_id = $2',
    [id, block.id],
  );
  await callApi(ctx, {
    method: 'PUT',
    path: `/api/v1/ministries/${id}/usual-setup/${block.id}`,
    body: {
      serves: true,
      shiftSplit: { kind: 'equal', count: 1 },
      headcounts: [
        ...((current[0]?.headcounts as unknown[] | undefined) ?? []),
        { shiftIndex: 0, sectorId, roleId, peopleNeeded: 1 },
      ],
    },
  });
}

/** The earliest Event of a Cycle that is still ahead. */
export async function firstEvent(ctx: Ctx, cycle: BoardInput['cycle']) {
  const id = await idOf(ctx, cycle);
  const row = await one(
    ctx,
    `select e.id from event e where e.cycle_id = $1 and e.start > now()
     and e.status <> 'cancelled' order by e.start limit 1`,
    [id],
  );
  return { cycleId: id, eventId: row.id as string };
}

/** As a ChurchAdmin: cancels the earliest Event ahead in a Cycle. */
export async function cancelFirstEvent(ctx: Ctx, cycle: BoardInput['cycle']) {
  const { cycleId: id, eventId } = await firstEvent(ctx, cycle);
  await callApi(ctx, {
    method: 'POST',
    path: `/api/v1/admin/cycles/${id}/events/${eventId}/cancel`,
    body: { confirmation: 'cancelar' },
  });
}

export async function emailOfName(ctx: Ctx, name: string) {
  const row = await one(ctx, `select email from "user" where name = $1`, [
    name,
  ]);
  return row.email as string;
}

/** Waits until the server has delivered a notification of this kind to a person. */
export async function notified(
  ctx: Ctx,
  // about: the person the alert names (`data.volunteerName`), when the seed
  // already holds alerts of that kind for the recipient.
  input: { name: string; kind: string; about?: string },
) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const rows = await ctx.query(
      `select 1 from notification n join "user" u on u.id = n.user_id
       where u.name = $1 and n.kind = $2
         and ($3::text is null or n.data->>'volunteerName' = $3)`,
      [input.name, input.kind, input.about ?? null],
    );
    if (rows.length > 0) return;
    await Bun.sleep(1_000);
  }
  throw new Error(`${input.name} never got a ${input.kind} notification`);
}

/** Signs out and back in through the form as a seed person (not a persona). */
export async function signInAsPerson(ctx: StepContext, name: string) {
  await ctx.page.context().clearCookies();
  await ctx.open('/login');
  await signInThroughForm(ctx.page, await emailOfName(ctx, name));
  await ctx.page.waitForURL((url) => url.pathname.startsWith('/app'));
}

/** Opens the bell in the top bar and waits for its panel. */
export async function openBell(page: Page) {
  await page
    .getByRole('button', { name: /^Notificações/ })
    .locator('visible=true')
    .first()
    .click();
  await page.getByRole('dialog').waitFor();
}

/** A dialog (or alert dialog) by its heading. */
export function modal(page: Page, title: string) {
  return page
    .locator('[role="dialog"], [role="alertdialog"]')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) });
}

/**
 * As the signed-in Volunteer: answers their availability check on a Cycle,
 * unavailable for every Kids Shift in it.
 */
export async function answerUnavailableForAll(
  ctx: Ctx,
  input: { name: string; cycle: BoardInput['cycle'] },
) {
  const id = await idOf(ctx, input.cycle);
  const check = await one(
    ctx,
    `select c.id from availability_check c
     join ministry_membership mm on mm.id = c.ministry_membership_id
     join volunteer v on v.id = mm.volunteer_id join "user" u on u.id = v.user_id
     join ministry m on m.id = mm.ministry_id
     where c.cycle_id = $1 and u.name = $2 and m.name = 'Kids'`,
    [id, input.name],
  );
  const shifts = await ctx.query(
    `select s.id from shift s join ministry_participation p on p.id = s.participation_id
     join event e on e.id = p.event_id join ministry m on m.id = p.ministry_id
     where e.cycle_id = $1 and m.name = 'Kids' and m.church_id = e.church_id`,
    [id],
  );
  await callApi(ctx, {
    method: 'PUT',
    path: `/api/v1/volunteer/availability-checks/${check.id}/answer`,
    body: { shiftIds: shifts.map((shift) => shift.id) },
  });
}

/** As a ChurchAdmin or the Ministry's leader: adds a Church Member to a Ministry with Roles. */
export async function addMember(
  ctx: Ctx,
  input: { ministry: string; name: string; roles: string[] },
) {
  const id = await ministryId(ctx, input.ministry);
  const member = await one(
    ctx,
    `select m.id from member m join "user" u on u.id = m.user_id
     join organization o on o.id = m.organization_id
     where o.slug = 'igreja-semente' and u.name = $1`,
    [input.name],
  );
  const roles = await ctx.query(
    'select id from role where ministry_id = $1 and name = any($2)',
    [id, input.roles],
  );
  await callApi(ctx, {
    method: 'POST',
    path: `/api/v1/ministries/${id}/members`,
    body: {
      memberId: member.id,
      ministryAccessLevel: 'volunteer',
      roleIds: roles.map((role) => role.id),
    },
  });
}

/** As a ChurchAdmin: moves the earliest Event ahead in a Cycle an hour later. */
export async function moveFirstEventLater(
  ctx: Ctx,
  cycle: BoardInput['cycle'],
) {
  const { cycleId: id, eventId } = await firstEvent(ctx, cycle);
  const row = await one(
    ctx,
    `select to_char((start + interval '1 hour') at time zone 'UTC',
       'YYYY-MM-DD"T"HH24:MI:SS"Z"') as start from event where id = $1`,
    [eventId],
  );
  await callApi(ctx, {
    method: 'POST',
    path: `/api/v1/admin/cycles/${id}/events/${eventId}/move`,
    body: { start: row.start },
  });
}

/** A person's Assignment in Igreja Semente: their earliest one ahead, or latest one ended. */
export async function assignmentOf(
  ctx: Ctx,
  input: { name: string; when?: 'ahead' | 'ended'; ministry?: string },
) {
  const ahead = (input.when ?? 'ahead') === 'ahead';
  const row = await one(
    ctx,
    `select a.id, p.ministry_id, e.cycle_id from assignment a
     join volunteer v on v.id = a.volunteer_id join "user" u on u.id = v.user_id
     join shift s on s.id = a.shift_id
     join ministry_participation p on p.id = a.participation_id
     join ministry m on m.id = p.ministry_id
     join event e on e.id = p.event_id
     where u.name = $1 and m.name = $2 and a.status <> 'cancelled'
       and (case when $3 then s.start_time > now() else s.end_time < now() end)
     order by case when $3 then s.start_time end asc,
              case when $3 then null else s.start_time end desc
     limit 1`,
    [input.name, input.ministry ?? 'Kids', ahead],
  );
  return {
    id: row.id as string,
    ministryId: row.ministry_id as string,
    cycleId: row.cycle_id as string,
  };
}

/** The Shift page of a person's Assignment. */
export async function shiftPath(
  ctx: Ctx,
  input: Parameters<typeof assignmentOf>[1],
) {
  return `/app/my-schedule/${(await assignmentOf(ctx, input)).id}`;
}

/** As the Volunteer: asks for a swap on their Assignment. */
export async function raiseSwap(
  ctx: Ctx,
  input: { name: string; ministry?: string },
) {
  const { id } = await assignmentOf(ctx, input);
  await callApi(ctx, {
    method: 'POST',
    path: `/api/v1/volunteer/assignments/${id}/swap-requests`,
    body: { note: 'Vou viajar com a família nesse fim de semana.' },
  });
}

/** The open Swap request on a person's earliest Assignment ahead. */
export async function openRequestOf(ctx: Ctx, name: string) {
  const { id, ministryId: ministry } = await assignmentOf(ctx, { name });
  const row = await one(
    ctx,
    `select id from swap_request where assignment_id = $1 and status = 'open'`,
    [id],
  );
  return { id: row.id as string, ministryId: ministry };
}

/** As a leader: keeps, or covers (with nobody, or a replacement), a person's open request. */
export async function answerSwap(
  ctx: Ctx,
  input: { name: string; answer: 'keep' | 'cover'; replacement?: string },
) {
  const request = await openRequestOf(ctx, input.name);
  await callApi(ctx, {
    method: 'POST',
    path: `/api/v1/ministries/${request.ministryId}/swap-requests/${request.id}/${input.answer}`,
    body: {
      reply: 'Combinado, obrigado por avisar.',
      ...(input.replacement
        ? { replacementVolunteerId: await volunteerId(ctx, input.replacement) }
        : {}),
    },
  });
}

/** Waits until every Swap request's undo window has ended (its notices go out then). */
export async function undoWindowsOver(ctx: Ctx) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const rows = await ctx.query(
      `select 1 from swap_request where undo_ends_at > now() - interval '1 second'`,
    );
    if (rows.length === 0) return;
    await Bun.sleep(500);
  }
  throw new Error('an undo window never ended');
}

/** A person's latest Swap request (of any status) on an Assignment in Kids' published Cycle. */
export async function requestIdOf(
  ctx: Ctx,
  input: { name: string; status?: string },
) {
  const row = await one(
    ctx,
    `select sr.id from swap_request sr join assignment a on a.id = sr.assignment_id
     join volunteer v on v.id = a.volunteer_id join "user" u on u.id = v.user_id
     where u.name = $1 and ($2::text is null or sr.status = $2)
     order by sr.raised_at desc limit 1`,
    [input.name, input.status ?? null],
  );
  return row.id as string;
}

/** Opens a Swap request's balloon on its spot from the board's "Troca" tag. */
export async function openRequestTag(page: Page, name: string) {
  await page
    .getByRole('button', { name: new RegExp(`^Pedido de troca de ${name}`) })
    .first()
    .click();
  await modal(page, 'Pedido de troca').waitFor();
}
