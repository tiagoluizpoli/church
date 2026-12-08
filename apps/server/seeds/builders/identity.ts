import { account, user } from '@church/db';
import type { SeedWriter } from '../recipe';
import {
  requireInsertedRow,
  requireInsertedRows,
} from './require-inserted-row';

export type SeededUser = typeof user.$inferSelect;

export interface BuildAuthenticatableUserInput {
  db: SeedWriter;
  id: string;
  name: string;
  email: string;
  /** Hashed once by the recipe and shared, because hashing is deliberately slow. */
  passwordHash: string;
}

/**
 * A User that can sign in with email and password: a verified `user` row plus
 * the Better Auth `credential` account that holds the password hash.
 */
export async function buildAuthenticatableUser({
  db,
  passwordHash,
  ...person
}: BuildAuthenticatableUserInput): Promise<SeededUser> {
  const [seeded] = await buildAuthenticatableUsers({
    db,
    passwordHash,
    users: [person],
  });
  return requireInsertedRow({
    rows: seeded ? [seeded] : [],
    description: `User ${person.email}`,
  });
}

/** One User of a set, without the writer and password hash they share. */
export type AuthenticatableUserSeed = Omit<
  BuildAuthenticatableUserInput,
  'db' | 'passwordHash'
>;

export interface BuildAuthenticatableUsersInput {
  db: SeedWriter;
  /** Hashed once by the recipe and shared, because hashing is deliberately slow. */
  passwordHash: string;
  users: readonly AuthenticatableUserSeed[];
}

/**
 * Users that can sign in, in two statements (users, then their credential
 * accounts), returned in the order given.
 */
export async function buildAuthenticatableUsers({
  db,
  passwordHash,
  users,
}: BuildAuthenticatableUsersInput): Promise<SeededUser[]> {
  if (users.length === 0) return [];
  const seeded = requireInsertedRows({
    rows: await db
      .insert(user)
      .values(
        users.map(({ id, name, email }) => ({
          id,
          name,
          email: email.toLowerCase(),
          emailVerified: true,
        })),
      )
      .returning(),
    expected: users.length,
    description: 'Users',
  });

  await db.insert(account).values(
    users.map(({ id }) => ({
      id: `credential-${id}`,
      accountId: id,
      providerId: 'credential',
      userId: id,
      password: passwordHash,
    })),
  );

  return seeded;
}

export interface BuildUserInput {
  db: SeedWriter;
  id: string;
  name: string;
  email: string;
  emailVerified?: boolean;
}

/**
 * A verified User with no credential account, for fixtures that act as the
 * User but never sign in. Use `buildAuthenticatableUser` when sign-in matters.
 */
export async function buildUser({
  db,
  id,
  name,
  email,
  emailVerified = true,
}: BuildUserInput): Promise<SeededUser> {
  return requireInsertedRow({
    rows: await db
      .insert(user)
      .values({ id, name, email: email.toLowerCase(), emailVerified })
      .returning(),
    description: `User ${email}`,
  });
}
