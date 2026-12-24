import { env } from '@church/env/server';
import { SEED_PERSONA_PASSWORD } from '@/seeds/blueprints/credentials';
import {
  allowed,
  defineRowGroup,
  denied,
  type HttpMethod,
  type MatrixOperation,
  type MatrixRequest,
} from '@/tests/http/authorization-matrix/matrix';

/** Lúcia Fontes (no Church): the account identity rows sign in or reset. */
const ACCOUNT_EMAIL = 'lucia.fontes@exemplo.test';
const NEW_PASSWORD = 'matrix-new-password-123';

interface IdentityTargets {
  primaryChurchId: string;
}

interface AuthOperationInput {
  method: HttpMethod;
  /** The path under `/api/auth/`. */
  path: string;
  target: string;
  request?: (targets: IdentityTargets) => Omit<MatrixRequest, 'params'>;
  expected: MatrixOperation<IdentityTargets>['expected'];
}

/**
 * One of Better Auth's routes, which the OpenAPI document lists as the one
 * catch-all `/api/auth/{*}` per method: the ones the web app calls, the
 * account changes any signed-in User can reach, and organization routes the
 * app shut.
 */
function authOperation({
  method,
  path,
  target,
  request = () => ({}),
  expected,
}: AuthOperationInput): MatrixOperation<IdentityTargets> {
  return {
    method,
    route: '/api/auth/{*}',
    operationId: null,
    variant: path,
    target,
    request: (targets) => ({ ...request(targets), params: { '*': path } }),
    expected,
  };
}

export const identityRows = defineRowGroup<IdentityTargets>({
  name: 'identity',
  targets: async ({ seeded }) => ({ primaryChurchId: seeded.church.id }),
  operations: [
    authOperation({
      method: 'GET',
      path: 'get-session',
      target: "the caller's session",
      expected: {
        signedOut: allowed(200),
        noChurch: allowed(200),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: allowed(200),
        leader: allowed(200),
        member: allowed(200),
        financeOnly: allowed(200),
        volunteer: allowed(200),
        secondChurchAdmin: allowed(200),
        staleMembership: allowed(200),
      },
    }),
    authOperation({
      method: 'POST',
      path: 'sign-in/email',
      target: "Lúcia Fontes's email and password",
      request: () => ({
        body: { email: ACCOUNT_EMAIL, password: SEED_PERSONA_PASSWORD },
      }),
      expected: {
        signedOut: allowed(200),
        noChurch: allowed(200),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: allowed(200),
        leader: allowed(200),
        member: allowed(200),
        financeOnly: allowed(200),
        volunteer: allowed(200),
        secondChurchAdmin: allowed(200),
        staleMembership: allowed(200),
      },
    }),
    authOperation({
      method: 'POST',
      path: 'sign-up/email',
      target: 'a new account',
      request: () => ({
        body: {
          name: 'Matrix Sign Up',
          email: 'sign.up@authorization-matrix.test',
          password: NEW_PASSWORD,
        },
      }),
      expected: {
        signedOut: denied(404, null),
        noChurch: denied(404, null),
        churchOwner: denied(404, null),
        churchAdmin: denied(404, null),
        ministryAdmin: denied(404, null),
        leader: denied(404, null),
        member: denied(404, null),
        financeOnly: denied(404, null),
        volunteer: denied(404, null),
        secondChurchAdmin: denied(404, null),
        staleMembership: denied(404, null),
      },
    }),
    authOperation({
      method: 'POST',
      path: 'sign-out',
      target: "the caller's session",
      request: () => ({ body: {} }),
      expected: {
        signedOut: allowed(200),
        noChurch: allowed(200),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: allowed(200),
        leader: allowed(200),
        member: allowed(200),
        financeOnly: allowed(200),
        volunteer: allowed(200),
        secondChurchAdmin: allowed(200),
        staleMembership: allowed(200),
      },
    }),
    authOperation({
      method: 'POST',
      path: 'request-password-reset',
      target: "Lúcia Fontes's email",
      request: () => ({
        body: {
          email: ACCOUNT_EMAIL,
          redirectTo: `${env.CORS_ORIGIN}/reset-password`,
        },
      }),
      expected: {
        signedOut: allowed(200),
        noChurch: allowed(200),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: allowed(200),
        leader: allowed(200),
        member: allowed(200),
        financeOnly: allowed(200),
        volunteer: allowed(200),
        secondChurchAdmin: allowed(200),
        staleMembership: allowed(200),
      },
    }),
    authOperation({
      method: 'POST',
      path: 'reset-password',
      target: 'a reset token that was never issued',
      request: () => ({
        body: { token: 'never-issued-token', newPassword: NEW_PASSWORD },
      }),
      expected: {
        signedOut: denied(400, 'INVALID_TOKEN'),
        noChurch: denied(400, 'INVALID_TOKEN'),
        churchOwner: denied(400, 'INVALID_TOKEN'),
        churchAdmin: denied(400, 'INVALID_TOKEN'),
        ministryAdmin: denied(400, 'INVALID_TOKEN'),
        leader: denied(400, 'INVALID_TOKEN'),
        member: denied(400, 'INVALID_TOKEN'),
        financeOnly: denied(400, 'INVALID_TOKEN'),
        volunteer: denied(400, 'INVALID_TOKEN'),
        secondChurchAdmin: denied(400, 'INVALID_TOKEN'),
        staleMembership: denied(400, 'INVALID_TOKEN'),
      },
    }),
    authOperation({
      method: 'POST',
      path: 'change-password',
      target: "the caller's own password",
      request: () => ({
        body: {
          currentPassword: SEED_PERSONA_PASSWORD,
          newPassword: NEW_PASSWORD,
        },
      }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: allowed(200),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: allowed(200),
        leader: allowed(200),
        member: allowed(200),
        financeOnly: allowed(200),
        volunteer: allowed(200),
        secondChurchAdmin: allowed(200),
        staleMembership: allowed(200),
      },
    }),
    authOperation({
      method: 'POST',
      path: 'update-user',
      // Closed (spec #1773, section 2): nobody writes a name or `image` through it.
      target: "the caller's own name and image",
      request: () => ({
        body: { name: 'Matrix Renamed', image: 'https://tracker.test/me.png' },
      }),
      expected: {
        signedOut: denied(404, null),
        noChurch: denied(404, null),
        churchOwner: denied(404, null),
        churchAdmin: denied(404, null),
        ministryAdmin: denied(404, null),
        leader: denied(404, null),
        member: denied(404, null),
        financeOnly: denied(404, null),
        volunteer: denied(404, null),
        secondChurchAdmin: denied(404, null),
        staleMembership: denied(404, null),
      },
    }),
    authOperation({
      method: 'GET',
      path: 'list-sessions',
      target: "the caller's sessions",
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: allowed(200),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: allowed(200),
        leader: allowed(200),
        member: allowed(200),
        financeOnly: allowed(200),
        volunteer: allowed(200),
        secondChurchAdmin: allowed(200),
        staleMembership: allowed(200),
      },
    }),
    authOperation({
      method: 'POST',
      path: 'organization/set-active',
      target: 'Igreja Semente',
      request: ({ primaryChurchId }) => ({
        body: { organizationId: primaryChurchId },
      }),
      expected: {
        signedOut: denied(404, null),
        noChurch: denied(404, null),
        churchOwner: denied(404, null),
        churchAdmin: denied(404, null),
        ministryAdmin: denied(404, null),
        leader: denied(404, null),
        member: denied(404, null),
        financeOnly: denied(404, null),
        volunteer: denied(404, null),
        secondChurchAdmin: denied(404, null),
        staleMembership: denied(404, null),
      },
    }),
    authOperation({
      method: 'GET',
      path: 'organization/list-members',
      target: "Igreja Semente's members",
      request: ({ primaryChurchId }) => ({
        query: { organizationId: primaryChurchId },
      }),
      expected: {
        signedOut: denied(404, null),
        noChurch: denied(404, null),
        churchOwner: denied(404, null),
        churchAdmin: denied(404, null),
        ministryAdmin: denied(404, null),
        leader: denied(404, null),
        member: denied(404, null),
        financeOnly: denied(404, null),
        volunteer: denied(404, null),
        secondChurchAdmin: denied(404, null),
        staleMembership: denied(404, null),
      },
    }),
    authOperation({
      method: 'POST',
      path: 'organization/update-member-role',
      target: "Rafael Moura's Church Membership, made admin",
      request: ({ primaryChurchId }) => ({
        body: {
          organizationId: primaryChurchId,
          memberId: 'rafael.moura@igreja-semente.test',
          role: 'admin',
        },
      }),
      expected: {
        signedOut: denied(404, null),
        noChurch: denied(404, null),
        churchOwner: denied(404, null),
        churchAdmin: denied(404, null),
        ministryAdmin: denied(404, null),
        leader: denied(404, null),
        member: denied(404, null),
        financeOnly: denied(404, null),
        volunteer: denied(404, null),
        secondChurchAdmin: denied(404, null),
        staleMembership: denied(404, null),
      },
    }),
  ],
});
