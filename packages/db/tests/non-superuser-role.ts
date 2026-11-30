import { randomBytes } from 'node:crypto';
import type pg from 'pg';

/**
 * A role like shared mode's (ADR-0018): LOGIN and CREATEDB, never a
 * superuser, so it owns only the databases it creates. Created on the
 * integration server by its admin; drop the role's databases before `drop`.
 */

const PASSWORD_BYTES = 16;

export interface NonSuperuserRole {
  name: string;
  /** `serverUrl` with this role's credentials. */
  serverUrl: string;
  drop: () => Promise<void>;
}

export interface CreateNonSuperuserRoleInput {
  admin: pg.Pool;
  serverUrl: string;
  /** Distinguishes suites, which may run in parallel. */
  suite: string;
}

export async function createNonSuperuserRole(
  input: CreateNonSuperuserRoleInput,
): Promise<NonSuperuserRole> {
  const { admin, suite } = input;
  const name = `church_test_${suite}_${process.pid}`;
  const password = randomBytes(PASSWORD_BYTES).toString('hex');
  // Safe to interpolate: the name is [a-z0-9_], the password hex.
  await admin.query(`drop role if exists "${name}"`);
  await admin.query(
    `create role "${name}" login createdb nosuperuser password '${password}'`,
  );

  const url = new URL(input.serverUrl);
  url.username = name;
  url.password = password;

  return {
    name,
    serverUrl: url.toString(),
    drop: async () => {
      await admin.query(`drop role if exists "${name}"`);
    },
  };
}
