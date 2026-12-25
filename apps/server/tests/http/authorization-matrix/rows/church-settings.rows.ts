import {
  church,
  churchAddress,
  churchModule,
  db,
  priceTable,
  termsAcceptance,
} from '@church/db';
import { and, asc, eq } from 'drizzle-orm';
import sharp from 'sharp';
import {
  allowed,
  defineRowGroup,
  denied,
} from '@/tests/http/authorization-matrix/matrix';
import { testDb } from '@/tests/integration/repositories/setup';
import { LAUNCH_PRICES, LAUNCHED_AT } from '@/tests/test-support/price-table';

interface ChurchSettingsTargets {
  churchId: string;
  /** Igreja Semente's settings as they stand, without the CNPJ. */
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
 * A turn-off waiting in Igreja Semente. Only a Module that is on can have one,
 * so the row's second run, with Scheduling off, has it on again for this call.
 */
async function waitForTurnOff({
  churchId,
}: ChurchSettingsTargets): Promise<void> {
  const asked = new Date();
  await db
    .update(churchModule)
    .set({ isOn: true, offRequestedAt: asked, offLatestAt: asked })
    .where(
      and(
        eq(churchModule.churchId, churchId),
        eq(churchModule.module, 'scheduling'),
      ),
    );
}

/**
 * Igreja Semente from before the Terms of Use: Volunteer Scheduling off and no
 * acceptance, so turning it on needs the Owner's. With the launch prices, as
 * every environment has them.
 */
async function offBeforeTheTerms({
  churchId,
}: ChurchSettingsTargets): Promise<void> {
  // Off, so never locked: in the locked run this row starts as in the others.
  await db
    .update(churchModule)
    .set({ isOn: false, lockedSince: null })
    .where(
      and(
        eq(churchModule.churchId, churchId),
        eq(churchModule.module, 'scheduling'),
      ),
    );
  await db
    .delete(termsAcceptance)
    .where(eq(termsAcceptance.churchId, churchId));
  await db.insert(priceTable).values(
    LAUNCH_PRICES.map((priceReais, index) => ({
      module: 'scheduling',
      memberRange: index + 1,
      priceReais,
      effectiveFrom: LAUNCHED_AT,
      announcedAt: LAUNCHED_AT,
    })),
  );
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
      churchId,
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
        // Left out: a CNPJ another Church holds is refused before the addresses.
        legalProfile: { legalName: null, cnpj: null, isPublic: false },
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
        "Igreja Semente's settings without the CNPJ, saved to the Active Church",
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
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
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
    {
      method: 'GET',
      route: '/api/v1/church-settings/modules',
      operationId: 'getChurchModules',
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
      method: 'PATCH',
      route: '/api/v1/church-settings/modules',
      operationId: 'updateChurchModules',
      target: 'Volunteer Scheduling, turned off in the Active Church',
      request: () => ({
        body: { changes: [{ module: 'scheduling', isOn: false }] },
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
      method: 'PATCH',
      route: '/api/v1/church-settings/modules',
      operationId: 'updateChurchModules',
      variant: 'turned on with the Terms of Use accepted',
      target:
        'Volunteer Scheduling, turned on in the Active Church with the Terms version in effect, before anyone accepted it there',
      arrange: offBeforeTheTerms,
      request: () => ({
        body: {
          changes: [{ module: 'scheduling', isOn: true }],
          acceptedTermsVersion: '1',
        },
      }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(200),
        // Only the Owner's acceptance counts; an Admin's is ignored.
        churchAdmin: denied(409, 'TERMS_NOT_ACCEPTED'),
        ministryAdmin: denied(403, 'FORBIDDEN'),
        leader: denied(403, 'FORBIDDEN'),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        // Igreja Colheita has it on already: nothing to turn on.
        secondChurchAdmin: allowed(200),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'POST',
      route: '/api/v1/church-settings/modules/next-bill',
      operationId: 'previewNextBill',
      target:
        "the Active Church's next Bill, with Volunteer Scheduling turned off",
      request: () => ({
        body: { changes: [{ module: 'scheduling', isOn: false }] },
      }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(200),
        // Bills are withheld from Admins: only the Owner and Finance see them.
        churchAdmin: denied(403, 'FORBIDDEN'),
        ministryAdmin: denied(403, 'FORBIDDEN'),
        leader: denied(403, 'FORBIDDEN'),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: allowed(200),
        volunteer: denied(403, 'FORBIDDEN'),
        // Igreja Colheita's Admin is its Owner: she sees her own Church's Bill.
        secondChurchAdmin: allowed(200),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
    {
      method: 'DELETE',
      route: '/api/v1/church-settings/modules/{module}/turn-off',
      operationId: 'cancelModuleTurnOff',
      target: "Igreja Semente's waiting turn-off of Volunteer Scheduling",
      arrange: waitForTurnOff,
      request: () => ({ params: { module: 'scheduling' } }),
      expected: {
        signedOut: denied(401, 'UNAUTHORIZED'),
        noChurch: denied(403, 'FORBIDDEN'),
        churchOwner: allowed(204),
        churchAdmin: allowed(204),
        ministryAdmin: denied(403, 'FORBIDDEN'),
        leader: denied(403, 'FORBIDDEN'),
        member: denied(403, 'FORBIDDEN'),
        financeOnly: denied(403, 'FORBIDDEN'),
        volunteer: denied(403, 'FORBIDDEN'),
        secondChurchAdmin: denied(409, 'MODULE_TURN_OFF_NOT_PENDING'),
        staleMembership: denied(403, 'FORBIDDEN'),
      },
    },
  ],
});
