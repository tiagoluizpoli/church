import {
  account,
  accountRelations,
  invitation,
  invitationRelations,
  member,
  memberRelations,
  organizationRelations,
  organization as organizationTable,
  session,
  sessionRelations,
  user,
  userRelations,
  verification,
} from '@church/db/schema';
import { env } from '@church/env/server';
import { type BetterAuthOptions, betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { organization } from 'better-auth/plugins/organization';
import { allowedOrigins } from './allowed-origins';
import { assertConfiguredRole } from './organization/assert-configured-role';
import { closedOrganizationPaths } from './organization/closed-http-paths';
import {
  organizationCreatorRole,
  organizationRoles,
} from './organization/roles';

// The auth and organization tables the adapter reads, named through the schema
// entry so no deep path depends on where the table files live.
const schema = {
  account,
  accountRelations,
  session,
  sessionRelations,
  user,
  userRelations,
  verification,
  invitation,
  invitationRelations,
  member,
  memberRelations,
  organization: organizationTable,
  organizationRelations,
};

type AuthDatabase = Parameters<typeof drizzleAdapter>[0];

type ResetPasswordMailer = NonNullable<
  NonNullable<BetterAuthOptions['emailAndPassword']>['sendResetPassword']
>;

export interface CreateAuthInput {
  /** Drizzle database or transaction the adapter reads and writes through. */
  database: AuthDatabase;
  /** Per-user Church membership cap; omitted keeps Better Auth's default. */
  organizationMembershipLimit?: number;
  /** Reset token lifetime in seconds; omitted keeps Better Auth's default. */
  resetPasswordTokenExpiresIn?: number;
  /** Omitted leaves password reset unavailable (no mail can be sent). */
  sendResetPassword?: ResetPasswordMailer;
  revokeSessionsOnPasswordReset?: boolean;
}

// Church-specific policy and email composition are supplied by the server at
// construction time, so there is no startup callback to race and no
// auth -> server import. Transaction-bound instances call this same function.
export function createAuth({
  database,
  organizationMembershipLimit,
  resetPasswordTokenExpiresIn,
  sendResetPassword,
  revokeSessionsOnPasswordReset,
}: CreateAuthInput) {
  const isSecureOrigin = env.BETTER_AUTH_URL.startsWith('https://');
  const organizationPlugin = organization({
    roles: organizationRoles,
    schema: {
      member: { fields: { role: 'betterAuthRole' } },
      invitation: {
        fields: { role: 'betterAuthRole' },
        additionalFields: {
          // The plugin declares `inviterId` required, but `inviter_id` is
          // nullable: it empties once the sender deletes their account and
          // the invitation stays valid (spec #1545). An additional field of
          // the same name replaces the built-in one. `input: false` makes the
          // invite body's validation drop it at runtime (its type still lists
          // it), so the plugin still writes the session user as the inviter
          // of every invitation it creates. Types still read it as a string.
          inviterId: {
            type: 'string',
            required: false,
            input: false,
            references: { model: 'user', field: 'id', onDelete: 'restrict' },
          },
        },
      },
    },
    creatorRole: organizationCreatorRole,
    // Churches are provisioned by the Platform Operator, never over HTTP,
    // so the plugin's create-organization route stays shut.
    allowUserToCreateOrganization: false,
    membershipLimit: organizationMembershipLimit,
    // Better Auth treats any custom `generateId` as predictable and then
    // requires a verified email to accept or reject an invitation by id.
    // Ours mints random UUIDs, and redemption proves the mailbox with its
    // own emailed code before the account exists, so that gate does not
    // apply; leaving it on rejects every newly redeemed User.
    requireEmailVerificationOnInvitation: false,
    // No invitation mailer: the plugin therefore sends nothing and mints no
    // token or link. Invitation delivery is the application's own concern.
    organizationHooks: {
      // The plugin's own role validation still accepts its built-in `admin`
      // and `owner`, and `add-member` validates nothing. These close it.
      beforeAddMember: async ({ member: newMember }) => {
        assertConfiguredRole({ role: newMember.role });
      },
      beforeUpdateMemberRole: async ({ newRole }) => {
        assertConfiguredRole({ role: newRole });
      },
      beforeCreateInvitation: async ({ invitation }) => {
        assertConfiguredRole({ role: invitation.role });
      },
    },
  });

  return betterAuth({
    database: drizzleAdapter(database, {
      provider: 'pg',

      schema: schema,
    }),
    trustedOrigins: [...allowedOrigins],
    emailAndPassword: {
      enabled: true,
      resetPasswordTokenExpiresIn,
      sendResetPassword,
      revokeSessionsOnPasswordReset,
    },
    // Public registration is deliberately unavailable, and so is every
    // organization route the app does not call (an allowlist): membership
    // data and changes go through the app's own API (ADR 0009). Redemption,
    // app-managed access changes and Church Settings use trusted server APIs,
    // which do not traverse these HTTP routes. `update-user` would let any
    // signed-in User write their own `name` and `image`; only the app's
    // Account photo operations write `image` (spec #1773, section 2).
    disabledPaths: [
      '/sign-up/email',
      '/update-user',
      ...closedOrganizationPaths({ endpoints: organizationPlugin.endpoints }),
    ],
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    advanced: {
      database: {
        // An `organization` row *is* a Church, and `church` plus every
        // `church_id` foreign key beneath it are `uuid`. Better Auth's default
        // id format would not fit those columns, so every id it mints is a
        // UUID.
        //
        // The function form, not the `'uuid'` shorthand: the shorthand stops
        // generating ids in JS and leaves them to the database, and Better
        // Auth's own tables (`user`, `session`, `account`) are `text` columns
        // with no default, so every insert would fail on a null id.
        generateId: () => crypto.randomUUID(),
      },
      defaultCookieAttributes: {
        // `Secure` cookies are silently dropped by browsers over plain HTTP
        // (e.g. LAN-IP dev access from a phone) — only require it, and the
        // stricter `SameSite=None` it implies, when actually serving HTTPS.
        sameSite: isSecureOrigin ? 'none' : 'lax',
        secure: isSecureOrigin,
        httpOnly: true,
      },
    },
    plugins: [organizationPlugin],
  });
}

export type Auth = ReturnType<typeof createAuth>;
