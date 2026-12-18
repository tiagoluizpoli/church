import { church, churchAddress } from '@church/db';
import { asc, eq } from 'drizzle-orm';
import sharp from 'sharp';
import {
  allowed,
  defineRowGroup,
  denied,
} from '@/tests/http/authorization-matrix/matrix';
import { testDb } from '@/tests/integration/repositories/setup';

interface ChurchSettingsTargets {
  /** Igreja Semente's settings as they stand, to save back unchanged. */
  settings: unknown;
  addressId: string;
  logoKey: string;
  logo: Uint8Array;
}

async function logoKeyOf(churchId: string): Promise<string | null> {
  const [row] = await testDb
    .select({ logoKey: church.logoKey })
    .from(church)
    .where(eq(church.id, churchId));
  return row?.logoKey ?? null;
}

/**
 * Church Settings (the settings page and its logo). No route names a Church:
 * each acts on the caller's Active Church, so Igreja Colheita's admin acts on
 * Igreja Colheita, and only Igreja Semente's ids (an address, a logo key, its
 * saved settings) reach across.
 */
export const churchSettingsRows = defineRowGroup<ChurchSettingsTargets>({
  name: 'Church Settings',
  targets: async ({ seeded, app, personas }) => {
    const churchId = seeded.church.id;
    const read = await app.inject({
      method: 'GET',
      url: '/api/v1/church-settings',
      headers: { cookie: personas.churchOwner.cookie ?? '' },
    });
    const current = read.json();
    const [address] = await testDb
      .select({ id: churchAddress.id })
      .from(churchAddress)
      .where(eq(churchAddress.churchId, churchId))
      .orderBy(asc(churchAddress.id))
      .limit(1);
    const logoKey = await logoKeyOf(churchId);
    if (!address || !logoKey) {
      throw new Error('Igreja Semente needs an address and a logo.');
    }
    return {
      settings: {
        name: current.name,
        website: current.website,
        accentColor: current.accentColor,
        contacts: current.contacts,
        contactGroups: current.contactGroups,
        addresses: current.addresses,
        socialLinks: current.socialLinks.map(
          ({ url, description }: { url: string; description: string }) => ({
            url,
            description,
          }),
        ),
        legalProfile: current.legalProfile ?? {
          legalName: null,
          cnpj: null,
          isPublic: false,
        },
      },
      addressId: address.id,
      logoKey,
      logo: await sharp({
        create: {
          width: 256,
          height: 256,
          channels: 3,
          background: { r: 20, g: 120, b: 60 },
        },
      })
        .png()
        .toBuffer(),
    };
  },
  operations: [
    {
      method: 'GET',
      route: '/api/v1/church-settings',
      operationId: 'getChurchSettings',
      target: "the caller's Active Church",
      request: () => ({}),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: denied(403, 'FORBIDDEN'),
        leader: denied(403, 'FORBIDDEN'),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: allowed(200),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'PUT',
      route: '/api/v1/church-settings',
      operationId: 'updateChurchSettings',
      target:
        "Igreja Semente's settings, saved back unchanged to the Active Church",
      request: ({ settings }) => ({ body: settings }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: denied(403, 'FORBIDDEN'),
        leader: denied(403, 'FORBIDDEN'),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(422, 'VALIDATION_ERROR'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'GET',
      route: '/api/v1/church-settings/slug-availability',
      operationId: 'getChurchSlugAvailability',
      target: 'a free slug, for the Active Church',
      request: () => ({ query: { slug: 'igreja-matriz-nova' } }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: denied(403, 'FORBIDDEN'),
        leader: denied(403, 'FORBIDDEN'),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: allowed(200),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'POST',
      route: '/api/v1/church-settings/addresses/usage',
      operationId: 'getChurchAddressUsage',
      target: "Igreja Semente's first address, asked of the Active Church",
      request: ({ addressId }) => ({ body: { addressIds: [addressId] } }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: denied(403, 'FORBIDDEN'),
        leader: denied(403, 'FORBIDDEN'),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'PUT',
      route: '/api/v1/church-settings/logo',
      operationId: 'uploadChurchLogo',
      target: 'a 256 px PNG logo, for the Active Church',
      request: ({ logo }) => ({
        file: {
          field: 'file',
          filename: 'logo.png',
          contentType: 'image/png',
          bytes: logo,
        },
      }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: denied(403, 'FORBIDDEN'),
        leader: denied(403, 'FORBIDDEN'),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: allowed(200),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'DELETE',
      route: '/api/v1/church-settings/logo',
      operationId: 'removeChurchLogo',
      target: "the Active Church's logo",
      request: () => ({}),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: denied(403, 'FORBIDDEN'),
        leader: denied(403, 'FORBIDDEN'),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: allowed(200),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'PUT',
      route: '/api/v1/church-settings/logo/restore',
      operationId: 'restoreChurchLogo',
      target: "Igreja Semente's seeded logo key, restored to the Active Church",
      request: ({ logoKey }) => ({ body: { key: logoKey } }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(200),
        churchAdmin: allowed(200),
        ministryAdmin: denied(403, 'FORBIDDEN'),
        leader: denied(403, 'FORBIDDEN'),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(422, 'LOGO_KEY_INVALID'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
  ],
});
