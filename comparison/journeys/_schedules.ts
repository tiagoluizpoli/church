import path from 'node:path';
import type { Page } from '@playwright/test';
import type { StepContext } from '@/journey';
import { screensPersonas, seedPassword } from '@/screens-personas';

/**
 * Schedule state for the schedules journeys (#1564): ids read from the
 * journey's database, setup through the side's API. Igreja Semente's seed has
 * three Cycles: the past month (sent, every Schedule published), the next
 * month (Kids published, with open Swap requests) and the month after (every
 * Schedule asking for availability, all answered).
 */

type Ctx = Pick<StepContext, 'query' | 'api'>;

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
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.getByRole('navigation', { name: 'Telas da escala' }).waitFor();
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
  const cycle = await ctx.api({
    method: 'POST',
    path: '/api/v1/admin/cycles',
    body: { name: 'Ciclo da jornada', ...range },
  });
  const id = cycle.id as string;
  if (input.templates ?? true) {
    const { templates } = (await ctx.api({
      method: 'GET',
      path: '/api/v1/admin/event-templates',
    })) as { templates: { id: string }[] };
    await ctx.api({
      method: 'POST',
      path: `/api/v1/admin/cycles/${id}/apply-templates`,
      body: { templateIds: templates.map((template) => template.id) },
    });
  }
  if (input.send ?? true) {
    await ctx.api({ method: 'POST', path: `/api/v1/admin/cycles/${id}/send` });
  }
  return { id };
}

/** Asks a Ministry's Schedule for availability (as its leader or a ChurchAdmin). */
export async function askAvailability(
  ctx: Ctx,
  input: { cycle: BoardInput['cycle']; ministry?: string },
) {
  await ctx.api({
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
  const proposal = (await ctx.api({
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
  await ctx.api({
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
  await ctx.api({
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
  return ctx.api({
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
      await ctx.api({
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
      await ctx.api({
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
  await ctx.api({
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
