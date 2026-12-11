import { createHash } from 'node:crypto';
import type { SQL } from 'bun';

/**
 * The two Users the `development` recipe gained for the screens personas
 * (#1561, owner decisions on #1563): a second Igreja Semente ChurchAdmin and a
 * User with no Church. `modules-baseline` predates them, so a side whose recipe
 * lacks them gets the same rows, ids and password inserted into its template,
 * and both sides render the same people.
 */

/** Same as apps/server/seeds/builders/derived-id.ts `deriveSeedId`. */
export function deriveSeedId(kind: string, parentIds: string[]): string {
  const hex = createHash('sha256')
    .update([kind, ...parentIds].join('\u0000'))
    .digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `${((Number.parseInt(hex[16] ?? '0', 16) & 0x3) | 0x8).toString(16)}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

export interface SeedPersonaUser {
  name: string;
  email: string;
  /** The Church slug where they are a ChurchAdmin; null for no Church at all. */
  adminOf: string | null;
}

export const SEED_PERSONA_USERS: readonly SeedPersonaUser[] = [
  {
    name: 'Sílvia Tavares',
    email: 'silvia.tavares@igreja-semente.test',
    adminOf: 'igreja-semente',
  },
  { name: 'Lúcia Fontes', email: 'lucia.fontes@exemplo.test', adminOf: null },
];

/** The ids the recipe gives a persona's User and Church Membership. */
export function seedPersonaIds(persona: SeedPersonaUser) {
  const userId = deriveSeedId('user', [persona.email]);
  const churchId = persona.adminOf
    ? deriveSeedId('church', [persona.adminOf])
    : null;
  return {
    userId,
    churchId,
    membershipId: churchId
      ? deriveSeedId('church-membership', [churchId, userId])
      : null,
  };
}

/**
 * Inserts each persona User the seeded database lacks, as the recipe writes
 * them: a verified User, a credential account with the seed's shared password
 * hash (taken from the Church's provisioning ChurchAdmin) and, for an admin,
 * an `admin` Church Membership. Returns the emails it inserted.
 */
export async function ensureSeedPersonaUsers(sql: SQL): Promise<string[]> {
  const inserted: string[] = [];
  for (const persona of SEED_PERSONA_USERS) {
    const existing: unknown[] =
      await sql`select 1 from "user" where email = ${persona.email}`;
    if (existing.length > 0) continue;
    const { userId, churchId, membershipId } = seedPersonaIds(persona);
    const [hash]: { password: string }[] =
      await sql`select a.password from account a
        join "user" u on u.id = a.user_id
        where a.provider_id = 'credential' and a.password is not null
          and u.email = 'helena.duarte@igreja-semente.test'`;
    if (!hash)
      throw new Error('seeded database has no Helena Duarte credential');
    await sql.begin(async (tx) => {
      await tx`insert into "user" (id, name, email, email_verified)
        values (${userId}, ${persona.name}, ${persona.email}, true)`;
      await tx`insert into account (id, account_id, provider_id, user_id, password, updated_at)
        values (${`credential-${userId}`}, ${userId}, 'credential', ${userId}, ${hash.password}, now())`;
      if (churchId && membershipId) {
        await tx`insert into member (id, organization_id, user_id, role)
          values (${membershipId}, ${churchId}, ${userId}, 'admin')`;
      }
    });
    inserted.push(persona.email);
  }
  return inserted;
}
