import { grantChurchRole, member } from '@church/db';
import { env } from '@church/env/server';
import { hashPassword } from 'better-auth/crypto';
import { and, eq } from 'drizzle-orm';
import { expect } from 'vitest';
import { userIdOf } from './seeded-targets';
import { SEED_PERSONA_PASSWORD } from '@/seeds/blueprints/credentials';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildAuthenticatableUser } from '@/seeds/builders/identity';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { testDb } from '@/tests/integration/repositories/setup';

/**
 * Every persona the matrix calls each operation as. The first eight are the
 * comparison harness's (`comparison/inventory/personas.yaml` on
 * `prototype/modules-comparison`), signed in as the `development` recipe's
 * Users; the next two complete the denials the harness does not reach, and
 * the last holds Financeiro and nothing else (#1544).
 */
export const PERSONA_KEYS = [
  'signedOut',
  'noChurch',
  'churchOwner',
  'churchAdmin',
  'ministryAdmin',
  'leader',
  'member',
  'volunteer',
  'secondChurchAdmin',
  'staleMembership',
  'financeOnly',
] as const;

export type PersonaKey = (typeof PERSONA_KEYS)[number];

export const PRIMARY_CHURCH_SLUG = 'igreja-semente';
export const SECOND_CHURCH_SLUG = 'igreja-colheita';

interface SeededPersona {
  /** The harness's key, for cross-reference. */
  harnessKey: string | null;
  email: string;
  /** The Church the persona selects after signing in; null selects none. */
  activeChurchSlug: string | null;
}

/** Signed-in personas the recipe already holds. */
const SEEDED_PERSONAS: Record<
  Exclude<PersonaKey, 'signedOut' | 'staleMembership' | 'financeOnly'>,
  SeededPersona
> = {
  // Lúcia Fontes: a User with no Church Membership.
  noChurch: {
    harnessKey: 'no-church',
    email: 'lucia.fontes@exemplo.test',
    activeChurchSlug: null,
  },
  // Helena Duarte redeemed Igreja Semente's provisioning invitation.
  churchOwner: {
    harnessKey: 'church-owner',
    email: 'helena.duarte@igreja-semente.test',
    activeChurchSlug: PRIMARY_CHURCH_SLUG,
  },
  // Sílvia Tavares: the second ChurchAdmin, serving in no Ministry.
  churchAdmin: {
    harnessKey: 'church-admin',
    email: 'silvia.tavares@igreja-semente.test',
    activeChurchSlug: PRIMARY_CHURCH_SLUG,
  },
  // Natália Viana: a Kids Ministry leader (no Ministry admin exists today).
  ministryAdmin: {
    harnessKey: 'ministry-admin',
    email: 'natalia.viana@igreja-semente.test',
    activeChurchSlug: PRIMARY_CHURCH_SLUG,
  },
  // Otávio Guimarães: the other Kids Ministry leader.
  leader: {
    harnessKey: 'leader',
    email: 'otavio.guimaraes@igreja-semente.test',
    activeChurchSlug: PRIMARY_CHURCH_SLUG,
  },
  // Vitória Ribeiro: a plain Church Member of Igreja Semente.
  member: {
    harnessKey: 'member',
    email: 'vitoria.ribeiro@igreja-colheita.test',
    activeChurchSlug: PRIMARY_CHURCH_SLUG,
  },
  // Rafael Moura: a Volunteer of Igreja Semente.
  volunteer: {
    harnessKey: 'volunteer',
    email: 'rafael.moura@igreja-semente.test',
    activeChurchSlug: PRIMARY_CHURCH_SLUG,
  },
  // Priscila Almeida: the ChurchAdmin of Igreja Colheita, calling Igreja
  // Semente's targets from her own Active Church.
  secondChurchAdmin: {
    harnessKey: null,
    email: 'priscila.almeida@igreja-colheita.test',
    activeChurchSlug: SECOND_CHURCH_SLUG,
  },
};

/**
 * Built by the matrix on top of the seed: a ChurchAdmin of Igreja Semente who
 * signed in and selected it, then lost the Church Membership. The session
 * still names Igreja Semente as its Active Church.
 */
const STALE_MEMBERSHIP_USER = {
  id: '5eed1648-0000-4000-8000-00000000057a',
  name: 'Matrix Stale Membership',
  email: 'stale.membership@authorization-matrix.test',
} as const;

/**
 * Built by the matrix on top of the seed, whose recipe gives nobody Financeiro:
 * a plain Church Member of Igreja Semente who holds Financeiro and nothing else.
 */
const FINANCE_ONLY_USER = {
  id: '5eed1648-0000-4000-8000-0000000f1a7c',
  name: 'Matrix Finance Only',
  email: 'finance.only@authorization-matrix.test',
} as const;

export interface PersonaSession {
  key: PersonaKey;
  /** null only when signed out. */
  userId: string | null;
  /** The `cookie` header the persona sends; null when signed out. */
  cookie: string | null;
}

export type PersonaSessions = Record<PersonaKey, PersonaSession>;

interface ChurchIds {
  primaryChurchId: string;
  secondChurchId: string;
}

interface SignInInput {
  app: FastifyTypedInstance;
  email: string;
}

function sessionCookies(setCookie: string | string[] | undefined): string {
  return [setCookie ?? []]
    .flat()
    .map((cookie) => cookie.split(';')[0])
    .join('; ');
}

async function signIn({ app, email }: SignInInput): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/auth/sign-in/email',
    headers: { origin: env.CORS_ORIGIN },
    payload: { email, password: SEED_PERSONA_PASSWORD },
  });
  expect(response.statusCode, `sign-in ${email}`).toBe(200);
  return sessionCookies(response.headers['set-cookie']);
}

interface SelectChurchInput {
  app: FastifyTypedInstance;
  cookie: string;
  churchId: string;
}

async function selectChurch({
  app,
  cookie,
  churchId,
}: SelectChurchInput): Promise<void> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/active-church/select',
    headers: { cookie, origin: env.CORS_ORIGIN },
    payload: { churchId },
  });
  expect(response.statusCode, `select ${churchId}`).toBeLessThan(300);
}

interface StaleMembershipInput extends ChurchIds {
  app: FastifyTypedInstance;
}

async function signInStaleMembership({
  app,
  primaryChurchId,
}: StaleMembershipInput): Promise<PersonaSession> {
  await buildAuthenticatableUser({
    db: testDb,
    ...STALE_MEMBERSHIP_USER,
    passwordHash: await hashPassword(SEED_PERSONA_PASSWORD),
  });
  await buildChurchMembership({
    db: testDb,
    churchId: primaryChurchId,
    userId: STALE_MEMBERSHIP_USER.id,
    accessLevel: 'admin',
  });
  const cookie = await signIn({ app, email: STALE_MEMBERSHIP_USER.email });
  await selectChurch({ app, cookie, churchId: primaryChurchId });
  await testDb
    .delete(member)
    .where(
      and(
        eq(member.userId, STALE_MEMBERSHIP_USER.id),
        eq(member.organizationId, primaryChurchId),
      ),
    );
  return {
    key: 'staleMembership',
    userId: STALE_MEMBERSHIP_USER.id,
    cookie,
  };
}

interface FinanceOnlyInput {
  app: FastifyTypedInstance;
  primaryChurchId: string;
}

async function signInFinanceOnly({
  app,
  primaryChurchId,
}: FinanceOnlyInput): Promise<PersonaSession> {
  await buildAuthenticatableUser({
    db: testDb,
    ...FINANCE_ONLY_USER,
    passwordHash: await hashPassword(SEED_PERSONA_PASSWORD),
  });
  const person = {
    db: testDb,
    churchId: primaryChurchId,
    userId: FINANCE_ONLY_USER.id,
  };
  await buildChurchMembership({ ...person, accessLevel: 'member' });
  await grantChurchRole({ ...person, role: 'finance' });
  const cookie = await signIn({ app, email: FINANCE_ONLY_USER.email });
  await selectChurch({ app, cookie, churchId: primaryChurchId });
  return { key: 'financeOnly', userId: FINANCE_ONLY_USER.id, cookie };
}

export interface SignInPersonasInput extends ChurchIds {
  app: FastifyTypedInstance;
}

/** Signs every persona in once, with its Active Church selected. */
export async function signInPersonas({
  app,
  primaryChurchId,
  secondChurchId,
}: SignInPersonasInput): Promise<PersonaSessions> {
  const churchIdBySlug: Record<string, string> = {
    [PRIMARY_CHURCH_SLUG]: primaryChurchId,
    [SECOND_CHURCH_SLUG]: secondChurchId,
  };
  const sessions: Partial<PersonaSessions> = {
    signedOut: { key: 'signedOut', userId: null, cookie: null },
  };
  for (const [key, persona] of Object.entries(SEEDED_PERSONAS) as [
    keyof typeof SEEDED_PERSONAS,
    SeededPersona,
  ][]) {
    const cookie = await signIn({ app, email: persona.email });
    if (persona.activeChurchSlug) {
      const churchId = churchIdBySlug[persona.activeChurchSlug];
      if (!churchId) throw new Error(`No Church ${persona.activeChurchSlug}.`);
      await selectChurch({ app, cookie, churchId });
    }
    sessions[key] = {
      key,
      userId: await userIdOf({ email: persona.email }),
      cookie,
    };
  }
  sessions.staleMembership = await signInStaleMembership({
    app,
    primaryChurchId,
    secondChurchId,
  });
  sessions.financeOnly = await signInFinanceOnly({ app, primaryChurchId });
  return sessions as PersonaSessions;
}
