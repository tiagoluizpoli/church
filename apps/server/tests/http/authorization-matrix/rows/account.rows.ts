import {
  allowed,
  defineRowGroup,
  denied,
} from '@/tests/http/authorization-matrix/matrix';

const SIGNED_IN_ALLOWED = {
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
};

/** The caller's own account, outside any Church (spec #1545): a session and nothing more. */
export const accountRows = defineRowGroup<Record<string, never>>({
  name: 'account',
  targets: async () => ({}),
  operations: [
    {
      method: 'GET',
      route: '/api/v1/account/deletion',
      operationId: 'getAccountDeletion',
      target: "the caller's own account",
      request: () => ({}),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        ...SIGNED_IN_ALLOWED,
      },
    },
    {
      method: 'POST',
      route: '/api/v1/account/deletion',
      operationId: 'deleteAccount',
      target: "the caller's own account, with a wrong password",
      request: () => ({ body: { password: 'matrix-password-123' } }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        ...SIGNED_IN_ALLOWED,
      },
    },
  ],
});
