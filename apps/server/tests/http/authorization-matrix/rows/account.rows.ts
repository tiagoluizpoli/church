import sharp from 'sharp';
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

interface AccountTargets {
  /** A square 256 px PNG, as the web's crop sends it. */
  photo: Uint8Array;
}

/**
 * The caller's own account, outside any Church (spec #1545), and their own
 * Account photo (spec #1773): a session and nothing more, so nobody reaches
 * anyone else's.
 */
export const accountRows = defineRowGroup<AccountTargets>({
  name: 'account',
  targets: async () => ({
    photo: await sharp({
      create: {
        width: 256,
        height: 256,
        channels: 3,
        background: { r: 200, g: 80, b: 40 },
      },
    })
      .png()
      .toBuffer(),
  }),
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
    {
      method: 'GET',
      route: '/api/v1/account/photo',
      operationId: 'getAccountPhoto',
      target: "the caller's own Account photo",
      request: () => ({}),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        ...SIGNED_IN_ALLOWED,
      },
    },
    {
      method: 'PUT',
      route: '/api/v1/account/photo',
      operationId: 'uploadAccountPhoto',
      target: "a 256 px PNG, as the caller's own Account photo",
      request: ({ photo }) => ({
        file: {
          field: 'file',
          filename: 'photo.png',
          contentType: 'image/png',
          bytes: photo,
        },
      }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        ...SIGNED_IN_ALLOWED,
      },
    },
    {
      method: 'DELETE',
      route: '/api/v1/account/photo',
      operationId: 'removeAccountPhoto',
      target: "the caller's own Account photo",
      request: () => ({}),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        ...SIGNED_IN_ALLOWED,
      },
    },
  ],
});
