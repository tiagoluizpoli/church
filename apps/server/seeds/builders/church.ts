import {
  addChurchMember,
  type ChurchAccessLevel,
  ChurchIdSchema,
  type ChurchRecord,
  church,
  churchAddress,
  churchContact,
  churchContactGroup,
  churchLegalProfile,
  churchSlugHistory,
  churchSocialLink,
  createChurch,
  grantChurchAdmin,
  invitation,
  member,
  user,
} from '@church/db';
import { detectSocialNetwork } from '@church/domain-rules/social-networks';
import type { ObjectStorage } from '@lunalabs/file-storage';
import type { CalendarDay } from '@lunalabs/time';
import { and, eq, inArray } from 'drizzle-orm';
import sharp from 'sharp';
import { ensurePlatformOperator } from '../../src/scripts/ensure-platform-operator';
import { provisionChurch } from '../../src/scripts/provision-church';
import { SEED_PLATFORM_OPERATOR_ID } from '../blueprints/credentials';
import type {
  ChurchAddressBlueprint,
  ChurchSocialLinkBlueprint,
} from '../blueprints/directory/types';
import type { SeedWriter } from '../recipe';
import { buildSchedulingOn } from './billing';
import { deriveSeedId } from './derived-id';
import { storeChurchLogo } from '@/modules/core/application/church-logo-pipeline';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { ChurchContact } from '@/modules/core/domain/church-contact';

export interface BuildProvisionedChurchInput {
  db: SeedWriter;
  id: string;
  name: string;
  /** Omitted, derived from the name through the Church Slug schema. */
  slug?: string;
  timezone: string;
  adminEmail: string;
  adminInvitationId: string;
  /** The day Volunteer Scheduling was turned on: the seed's base date; omitted, today. */
  trialStartDay?: CalendarDay;
}

export interface ProvisionedChurch {
  church: ChurchRecord;
  /** The pending first Church Invitation provisioning addressed to `adminEmail`. */
  adminInvitationId: string;
  /** The relative link provisioning prints for hand delivery. */
  redemptionPath: string;
}

/**
 * Church Provisioning is a domain origin every seeded Church must pass
 * through, so this runs the real operation — organization, Church extension
 * row, first Church Invitation and its Operator Action — as the local
 * stand-in Platform Operator, then turns Volunteer Scheduling on: a
 * provisioned Church has no paid Module.
 */
export async function buildProvisionedChurch({
  db,
  id,
  name,
  slug,
  timezone,
  adminEmail,
  adminInvitationId,
  trialStartDay,
}: BuildProvisionedChurchInput): Promise<ProvisionedChurch> {
  const operator = await ensurePlatformOperator({
    db,
    id: SEED_PLATFORM_OPERATOR_ID,
  });
  const provisioned = await provisionChurch({
    db,
    id,
    churchName: name,
    churchSlug: slug,
    timezone,
    adminEmail,
    operatorUserId: operator.id,
    reason: 'Seed: development recipe',
    invitationId: adminInvitationId,
    // Derived from the Church's own derived id, so a reseed repeats it.
    operatorActionId: deriveSeedId({
      kind: 'operator-action',
      parentIds: [id],
    }),
    // The seed redeems the invitation itself, so its path is already spent.
    reportRedemptionPath: false,
  });
  await buildSchedulingOn({
    db,
    churchId: provisioned.church.id,
    timezone,
    startDay: trialStartDay,
  });

  return {
    church: provisioned.church,
    adminInvitationId: provisioned.invitationId,
    redemptionPath: provisioned.redemptionPath,
  };
}

export interface ChurchGrantSeedIdInput {
  churchId: string;
  userId: string;
}

/** The derived id of a person's Church-wide grant, so a reload repeats it. */
function churchGrantSeedId({
  churchId,
  userId,
}: ChurchGrantSeedIdInput): string {
  return deriveSeedId({ kind: 'church-grant', parentIds: [churchId, userId] });
}

export interface RedeemChurchInvitationInput {
  db: SeedWriter;
  invitationId: string;
  userId: string;
  churchMembershipId: string;
}

/**
 * Direct-state builder, exceptional-fixture purpose: real redemption is
 * Better Auth's `acceptInvitation`, which needs a signed-in HTTP session a
 * seed does not have. This records the same outcome — the invitation
 * accepted and the invitee's Church Membership at the invited Access Level —
 * and refuses anything redemption itself would refuse.
 */
export async function redeemChurchInvitation({
  db,
  invitationId,
  userId,
  churchMembershipId,
}: RedeemChurchInvitationInput): Promise<void> {
  const [pending] = await db
    .select()
    .from(invitation)
    .where(
      and(eq(invitation.id, invitationId), eq(invitation.status, 'pending')),
    );
  if (!pending) {
    throw new Error(`Pending Church Invitation not found: ${invitationId}`);
  }

  const [invitee] = await db
    .select({ email: user.email })
    .from(user)
    .where(eq(user.id, userId));
  if (invitee?.email !== pending.email.toLowerCase()) {
    throw new Error(
      `Church Invitation ${invitationId} is not addressed to User ${userId}.`,
    );
  }

  const { organizationId: churchId, offeredAccessRole } = pending;
  const accessLevel = offeredAccessRole ?? 'member';
  const grantId = churchGrantSeedId({ churchId, userId });

  await db
    .update(invitation)
    .set({ status: 'accepted' })
    .where(eq(invitation.id, invitationId));

  await addChurchMember({
    db,
    churchId,
    userId,
    accessLevel,
    id: churchMembershipId,
    grantId,
  });
}

export interface BuildChurchSettingsInput {
  db: SeedWriter;
  churchId: string;
  website: string | null;
  accentColor: string | null;
}

/** Direct-state builder: the Church Settings fields the Church extension row holds. */
export async function buildChurchSettings({
  db,
  churchId,
  website,
  accentColor,
}: BuildChurchSettingsInput): Promise<void> {
  await db
    .update(church)
    .set({ website, accentColor })
    .where(eq(church.id, churchId));
}

export interface BuildChurchContactGroupsInput {
  db: SeedWriter;
  churchId: string;
  /** Group names in display order; each is created once. */
  names: readonly string[];
}

/** Direct-state builder: the Church's Contact Groups; returns their ids by name. */
export async function buildChurchContactGroups({
  db,
  churchId,
  names,
}: BuildChurchContactGroupsInput): Promise<Map<string, string>> {
  const groups = names.map((name, position) => ({
    id: deriveSeedId({
      kind: 'church-contact-group',
      parentIds: [churchId, String(position)],
    }),
    churchId,
    name,
    position,
  }));
  if (groups.length > 0) await db.insert(churchContactGroup).values(groups);
  return new Map(groups.map(({ name, id }) => [name, id]));
}

export interface BuildChurchContactsInput {
  db: SeedWriter;
  churchId: string;
  contacts: ChurchContact[];
  /** Group ids by name, from `buildChurchContactGroups`. */
  groupIds: ReadonlyMap<string, string>;
}

/** Direct-state builder: the Church Contacts of a Church, in the given order. */
export async function buildChurchContacts({
  db,
  churchId,
  contacts,
  groupIds,
}: BuildChurchContactsInput): Promise<void> {
  if (contacts.length === 0) return;
  await db.insert(churchContact).values(
    contacts.map(({ group, ...contact }, position) => ({
      ...contact,
      groupId: group ? (groupIds.get(group) ?? null) : null,
      id: deriveSeedId({
        kind: 'church-contact',
        parentIds: [churchId, String(position)],
      }),
      churchId,
      position,
    })),
  );
}

export interface BuildChurchAddressesInput {
  db: SeedWriter;
  churchId: string;
  addresses: readonly ChurchAddressBlueprint[];
}

export interface ChurchAddressSeedIdInput {
  churchId: string;
  position: number;
}

/** The derived id of the Church's address at `position` in its blueprint. */
export function churchAddressSeedId({
  churchId,
  position,
}: ChurchAddressSeedIdInput): string {
  return deriveSeedId({
    kind: 'church-address',
    parentIds: [churchId, String(position)],
  });
}

interface ChurchAddressRowInput {
  churchId: string;
  address: ChurchAddressBlueprint;
  position: number;
  isMain: boolean;
}

function churchAddressRow({
  churchId,
  address,
  position,
  isMain,
}: ChurchAddressRowInput) {
  return {
    id: churchAddressSeedId({ churchId, position }),
    churchId,
    label: address.label ?? null,
    street: address.street,
    number: address.number,
    complement: address.complement ?? null,
    bairro: address.bairro,
    city: address.city,
    uf: address.uf,
    cep: address.cep?.replace('-', '') ?? null,
    isPublic: address.isPublic ?? true,
    isMain,
    position,
    latitude: address.pin?.latitude ?? null,
    longitude: address.pin?.longitude ?? null,
    pinSource: address.pin?.source ?? null,
  };
}

/** Direct-state builder: the Church's addresses in order, the first one main. */
export async function buildChurchAddresses({
  db,
  churchId,
  addresses,
}: BuildChurchAddressesInput): Promise<void> {
  if (addresses.length === 0) return;
  await db.insert(churchAddress).values(
    addresses.map((address, position) =>
      churchAddressRow({
        churchId,
        address,
        position,
        isMain: position === 0,
      }),
    ),
  );
}

export interface BuildChurchAddressInput {
  db: SeedWriter;
  churchId: string;
  address: ChurchAddressBlueprint;
  position: number;
  /** One address per Church is main (the database holds it). */
  isMain: boolean;
}

/** Direct-state builder: one Church Address at `position`; returns its id. */
export async function buildChurchAddress({
  db,
  ...input
}: BuildChurchAddressInput): Promise<string> {
  const row = churchAddressRow(input);
  await db.insert(churchAddress).values(row);
  return row.id;
}

export interface BuildChurchLogoInput {
  db: SeedWriter;
  objectStorage: ObjectStorage;
  churchId: string;
  svg: string;
}

/** Uploads the logo through the app's own pipeline and points the Church at it. */
export async function buildChurchLogo({
  db,
  objectStorage,
  churchId,
  svg,
}: BuildChurchLogoInput): Promise<string> {
  const bytes = await sharp(Buffer.from(svg)).png().toBuffer();
  const logoKey = await storeChurchLogo({
    objectStorage,
    churchId: ChurchId.from(churchId),
    bytes,
  });
  await db.update(church).set({ logoKey }).where(eq(church.id, churchId));
  return logoKey;
}

export interface BuildChurchInput {
  db: SeedWriter;
  id: string;
  name: string;
  slug: string;
  timezone: string;
  /** The day Volunteer Scheduling was turned on; omitted, today. */
  trialStartDay?: CalendarDay;
}

/**
 * Direct-state builder, exceptional-fixture purpose: both halves of a Church
 * (organization and Church extension row) without the Platform Operator or the
 * first Church Invitation that Church Provisioning adds, with Volunteer
 * Scheduling on as `buildProvisionedChurch` has it. For fixtures whose
 * behavior does not depend on how the Church came to be; use
 * `buildProvisionedChurch` when it does.
 */
export async function buildChurch({
  db,
  id,
  name,
  slug,
  timezone,
  trialStartDay,
}: BuildChurchInput): Promise<ChurchRecord> {
  const built = await createChurch({ db, id, name, slug, timezone });
  await buildSchedulingOn({
    db,
    churchId: id,
    timezone,
    startDay: trialStartDay,
  });
  return built;
}

export interface BuildChurchMembershipInput {
  db: SeedWriter;
  churchId: string;
  userId: string;
  accessLevel: ChurchAccessLevel;
  id?: string;
}

/** A Church Membership at an Access Level, recorded without an invitation. */
export async function buildChurchMembership({
  db,
  churchId,
  userId,
  accessLevel,
  id,
}: BuildChurchMembershipInput): Promise<void> {
  const grantId = churchGrantSeedId({ churchId, userId });
  await addChurchMember({
    db,
    churchId,
    userId,
    accessLevel,
    id,
    grantId,
  });
}

/** One new Church Membership of a set. */
export interface NewChurchMembershipSeed {
  userId: string;
  id: string;
}

export interface BuildNewChurchMembershipsInput {
  db: SeedWriter;
  churchId: string;
  accessLevel: ChurchAccessLevel;
  memberships: readonly NewChurchMembershipSeed[];
}

/**
 * Church Memberships for Users who hold none in `churchId` yet, inserted at
 * once; refuses, unlike `buildChurchMembership`, when one already does.
 */
export async function buildNewChurchMemberships({
  db,
  churchId,
  accessLevel,
  memberships,
}: BuildNewChurchMembershipsInput): Promise<void> {
  if (memberships.length === 0) return;
  const organizationId = ChurchIdSchema.parse(churchId);
  const userIds = memberships.map(({ userId }) => userId);
  const [existing] = await db
    .select({ userId: member.userId })
    .from(member)
    .where(
      and(
        eq(member.organizationId, organizationId),
        inArray(member.userId, userIds),
      ),
    )
    .limit(1);
  if (existing) {
    throw new Error(
      `User ${existing.userId} already holds a Church Membership in ${churchId}.`,
    );
  }
  await db.insert(member).values(
    memberships.map(({ userId, id }) => ({
      id,
      organizationId,
      userId,
    })),
  );
  if (accessLevel !== 'admin') return;
  for (const userId of userIds) {
    const id = churchGrantSeedId({ churchId, userId });
    await grantChurchAdmin({ db, churchId: organizationId, userId, id });
  }
}

export interface BuildChurchSocialLinksInput {
  db: SeedWriter;
  churchId: string;
  socialLinks: readonly ChurchSocialLinkBlueprint[];
  /** Group ids by name, from `buildChurchContactGroups`. */
  groupIds: ReadonlyMap<string, string>;
}

/** Direct-state builder: the Church's Social Links in order, networks detected from the URLs. */
export async function buildChurchSocialLinks({
  db,
  churchId,
  socialLinks,
  groupIds,
}: BuildChurchSocialLinksInput): Promise<void> {
  if (socialLinks.length === 0) return;
  await db.insert(churchSocialLink).values(
    socialLinks.map((link, position) => {
      const detection = detectSocialNetwork({ url: link.url });
      if ('refusal' in detection) {
        throw new Error(`Seed social link ${link.url}: ${detection.refusal}`);
      }
      return {
        id: deriveSeedId({
          kind: 'church-social-link',
          parentIds: [churchId, String(position)],
        }),
        churchId,
        url: link.url,
        network: detection.network,
        description: link.description ?? null,
        groupId: link.group ? (groupIds.get(link.group) ?? null) : null,
        position,
      };
    }),
  );
}

export interface BuildChurchLegalProfileInput {
  db: SeedWriter;
  churchId: string;
  legalProfile?: { legalName: string; cnpj: string; isPublic: boolean };
}

/** Direct-state builder: the Church Legal Profile, when the blueprint has one. */
export async function buildChurchLegalProfile({
  db,
  churchId,
  legalProfile,
}: BuildChurchLegalProfileInput): Promise<void> {
  if (!legalProfile) return;
  await db.insert(churchLegalProfile).values({
    churchId,
    legalName: legalProfile.legalName,
    documentNumber: legalProfile.cnpj,
    isPublic: legalProfile.isPublic,
  });
}

export interface BuildChurchSlugHistoryInput {
  db: SeedWriter;
  churchId: string;
  slugs: readonly string[];
}

/** Direct-state builder: Church Slugs the Church gave up, kept reserved to it. */
export async function buildChurchSlugHistory({
  db,
  churchId,
  slugs,
}: BuildChurchSlugHistoryInput): Promise<void> {
  if (slugs.length === 0) return;
  await db
    .insert(churchSlugHistory)
    .values(slugs.map((slug) => ({ slug, churchId })));
}
