import { PASSWORD } from './access';
import type { Side } from '@/baseline';
import type { StepContext } from '@/journey';

/**
 * Invitations a journey sets up over the API (#1564). Each side runs the same
 * step on its own database, so an id is kept per side.
 */
export type PerSide = Partial<Record<Side, string>>;

export function idOf(ids: PerSide, side: Side): string {
  const id = ids[side];
  if (!id) throw new Error(`no id for the ${side} side yet`);
  return id;
}

/** A ChurchAdmin of the Active Church invites an address as Administrador. */
export async function inviteAdmin(
  { api }: StepContext,
  email: string,
): Promise<string> {
  const created = await api({
    method: 'POST',
    path: '/api/v1/invitations/admin',
    body: { email },
  });
  return created.id as string;
}

/** The id of a Ministry of the Active Church, by name. */
export async function ministryId(
  { query }: Pick<StepContext, 'query'>,
  name: string,
  church = 'igreja-semente',
): Promise<string> {
  const rows = await query(
    `select m.id from ministry m join organization o on o.id = m.church_id
     where o.slug = $1 and m.name = $2`,
    [church, name],
  );
  const id = rows[0]?.id as string | undefined;
  if (!id) throw new Error(`no Ministry "${name}" in ${church}`);
  return id;
}

/** The ids of Roles of a Ministry, by name. */
export async function roleIds(
  { query }: StepContext,
  ministry: string,
  names: string[],
): Promise<string[]> {
  const rows = await query(
    'select r.id, r.name from role r where r.ministry_id = $1 and r.archived_at is null',
    [ministry],
  );
  return names.map((name) => {
    const found = rows.find((row) => row.name === name);
    if (!found) throw new Error(`no Role "${name}"`);
    return found.id as string;
  });
}

/**
 * A ChurchAdmin or leader invites an address to a Ministry (with the Church
 * Invitation it rides on, for someone outside the Church). Returns the
 * Ministry Invitation's id.
 */
export async function inviteToMinistry(
  { api }: StepContext,
  input: {
    ministryId: string;
    email: string;
    level: 'leader' | 'volunteer';
    roleIds?: string[];
  },
): Promise<string> {
  const created = await api({
    method: 'POST',
    path: `/api/v1/ministries/${input.ministryId}/invitations`,
    body: {
      email: input.email,
      ministryAccessLevel: input.level,
      roleIds: input.roleIds ?? [],
    },
  });
  return created.id as string;
}

/** The Church Invitation a Ministry Invitation rides on. */
export async function churchInvitationOf(
  { query }: StepContext,
  ministryInvitationId: string,
): Promise<string> {
  const rows = await query(
    'select church_invitation_id from ministry_invitation where id = $1',
    [ministryInvitationId],
  );
  const id = rows[0]?.church_invitation_id as string | undefined;
  if (!id) throw new Error(`no Church Invitation for ${ministryInvitationId}`);
  return id;
}

/** A seeded Church Invitation's id, by the address it was sent to. */
export async function invitationTo(
  { query }: StepContext,
  email: string,
): Promise<string> {
  const rows = await query(
    'select id from invitation where email = $1 order by created_at desc limit 1',
    [email],
  );
  const id = rows[0]?.id as string | undefined;
  if (!id) throw new Error(`no Church Invitation to ${email}`);
  return id;
}

/** A ChurchAdmin revokes a Church Invitation (and its pending Ministry offers). */
export async function revokeChurchInvitation({ api }: StepContext, id: string) {
  await api({
    method: 'POST',
    path: `/api/v1/invitations/church/${id}/revoke`,
  });
}

/** The verification code the join page last sent, read back over the debug route. */
export async function verificationCode(
  { api }: StepContext,
  churchInvitationId: string,
): Promise<string> {
  const answer = await api({
    method: 'GET',
    path: `/api/v1/redemption/church/${churchInvitationId}/debug-code`,
  });
  return String(answer.code);
}

/** The Kids Ministry of Igreja Semente offered to an address as Volunteer (Auxiliar). */
export async function inviteToKids(
  context: StepContext,
  email: string,
  church = 'igreja-semente',
): Promise<{ ministryInvitation: string; churchInvitation: string }> {
  const kids = await ministryId(context, 'Kids', church);
  const ministryInvitation = await inviteToMinistry(context, {
    ministryId: kids,
    email,
    level: 'volunteer',
    roleIds: await roleIds(context, kids, ['Auxiliar']),
  });
  return {
    ministryInvitation,
    churchInvitation: await churchInvitationOf(context, ministryInvitation),
  };
}

const COLHEITA_ADMIN = 'priscila.almeida@igreja-colheita.test';

/**
 * Signs the page in as Igreja Colheita's admin (no persona of its own) with
 * Igreja Colheita active, for setup that only she can do.
 */
export async function signInAsColheitaAdmin(context: StepContext) {
  await context.page.context().clearCookies();
  await context.api({
    method: 'POST',
    path: '/api/auth/sign-in/email',
    body: { email: COLHEITA_ADMIN, password: PASSWORD },
  });
  const rows = await context.query(
    "select id from organization where slug = 'igreja-colheita'",
  );
  await context.api({
    method: 'POST',
    path: '/api/v1/active-church/select',
    body: { churchId: rows[0]?.id },
  });
}

/** An admin revokes a Ministry offer (its Church Invitation goes too when nothing else uses it). */
export async function revokeMinistryInvitation(
  context: StepContext,
  input: { ministry: string; id: string },
) {
  const ministry = await ministryId(context, input.ministry);
  await context.api({
    method: 'POST',
    path: `/api/v1/ministries/${ministry}/invitations/${input.id}/revoke`,
  });
}
