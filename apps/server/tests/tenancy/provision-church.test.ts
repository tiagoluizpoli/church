import {
  churchSlugHistory,
  createChurch,
  invitation,
  operatorAction,
  organization,
  user,
} from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
import { count, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ChurchSlugTakenError } from '@/modules/core/domain/errors/church-slug-taken';
import {
  type ProvisionChurchInput,
  provisionChurch,
  repairChurchInvitation,
} from '@/scripts/provision-church';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';

const OPERATOR_USER_ID = 'operator-1';
const REASON = 'Test: provision a Church';
/** 15:00 UTC on 21 December 2026. */
const NOW = parseInstant({ value: '2026-12-21T15:00:00.000Z' });

const operatorActions = () => testDb.select().from(operatorAction);

const churchesNamed = async (name: string) => {
  const [row] = await testDb
    .select({ value: count() })
    .from(organization)
    .where(eq(organization.name, name));
  return row?.value;
};

async function seedOperator(): Promise<void> {
  await testDb.insert(user).values({
    id: OPERATOR_USER_ID,
    name: 'Platform Operator',
    email: 'operator@church.test',
    emailVerified: true,
  });
}

describe('provisionChurch', () => {
  beforeEach(async () => {
    await truncateAll();
    await seedOperator();
  });

  it('creates the organization, Church extension row and first Church Invitation in one call', async () => {
    const result = await provisionChurch({
      db: testDb,
      churchName: 'First Church',
      churchSlug: 'first-church',
      adminEmail: 'admin@first-church.test',
      operatorUserId: OPERATOR_USER_ID,
      reason: REASON,
    });

    expect(result.church.slug).toBe('first-church');
    expect(result.redemptionPath).toBe(
      `/invitations/church/${result.invitationId}`,
    );

    const [invitationRow] = await testDb
      .select()
      .from(invitation)
      .where(eq(invitation.id, result.invitationId));

    expect(invitationRow).toMatchObject({
      organizationId: result.church.id,
      email: 'admin@first-church.test',
      offeredAccessRole: 'admin',
      status: 'pending',
      inviterId: OPERATOR_USER_ID,
    });
  });

  it('derives the Church Slug from the name when none is given', async () => {
    const result = await provisionChurch({
      db: testDb,
      churchName: 'Igreja Batista Esperança',
      adminEmail: 'admin@esperanca.test',
      operatorUserId: OPERATOR_USER_ID,
      reason: REASON,
    });

    expect(result.church.slug).toBe('igreja-batista-esperanca');
  });

  it('refuses a slug the schema refuses, derived or given', async () => {
    await expect(
      provisionChurch({
        db: testDb,
        churchName: 'Admin',
        adminEmail: 'admin@admin.test',
        operatorUserId: OPERATOR_USER_ID,
        reason: REASON,
      }),
    ).rejects.toThrow('is reserved by the platform');
  });

  it('refuses a slug another Church gave up', async () => {
    const former = await createChurch({
      db: testDb,
      name: 'Former',
      slug: 'former-name',
    });
    await testDb
      .insert(churchSlugHistory)
      .values({ slug: 'old-name', churchId: former.id });

    await expect(
      provisionChurch({
        db: testDb,
        churchName: 'Old Name',
        adminEmail: 'admin@old-name.test',
        operatorUserId: OPERATOR_USER_ID,
        reason: REASON,
      }),
    ).rejects.toBeInstanceOf(ChurchSlugTakenError);
  });

  it('prefixes the printed path with baseUrl but returns a relative path', async () => {
    const result = await provisionChurch({
      db: testDb,
      churchName: 'Based Church',
      churchSlug: 'based-church',
      adminEmail: 'admin@based-church.test',
      operatorUserId: OPERATOR_USER_ID,
      reason: REASON,
      baseUrl: 'https://church.example.com',
    });

    expect(result.redemptionPath).toBe(
      `/invitations/church/${result.invitationId}`,
    );
  });

  it('pins the first Church Invitation and stays silent when a fixture asks', async () => {
    const invitationId = '5eed0000-0000-4000-8000-00000000f001';
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    const result = await provisionChurch({
      db: testDb,
      churchName: 'Pinned Church',
      churchSlug: 'pinned-church',
      adminEmail: 'admin@pinned-church.test',
      operatorUserId: OPERATOR_USER_ID,
      reason: REASON,
      invitationId,
      reportRedemptionPath: false,
    });
    const printed = logSpy.mock.calls.flat();
    logSpy.mockRestore();

    expect(result.invitationId).toBe(invitationId);
    expect(result.redemptionPath).toBe(`/invitations/church/${invitationId}`);
    expect(printed).not.toContainEqual(
      expect.stringContaining('Redemption path'),
    );
  });

  it('throws a named domain error on slug collision and leaves no partial Church', async () => {
    await provisionChurch({
      db: testDb,
      churchName: 'Taken Church',
      churchSlug: 'taken-slug',
      adminEmail: 'admin@taken-church.test',
      operatorUserId: OPERATOR_USER_ID,
      reason: REASON,
    });

    await expect(
      provisionChurch({
        db: testDb,
        churchName: 'Impostor Church',
        churchSlug: 'taken-slug',
        adminEmail: 'admin@impostor-church.test',
        operatorUserId: OPERATOR_USER_ID,
        reason: REASON,
      }),
    ).rejects.toBeInstanceOf(ChurchSlugTakenError);

    const organizationRows = await testDb
      .select({ value: count() })
      .from(organization)
      .where(eq(organization.slug, 'taken-slug'));
    expect(organizationRows[0]?.value).toBe(1);

    const invitationRows = await testDb
      .select({ value: count() })
      .from(invitation)
      .where(eq(invitation.email, 'admin@impostor-church.test'));
    expect(invitationRows[0]?.value).toBe(0);
  });

  it('rejects a malformed admin email', async () => {
    await expect(
      provisionChurch({
        db: testDb,
        churchName: 'Bad Email Church',
        churchSlug: 'bad-email-church',
        adminEmail: 'not-an-email',
        operatorUserId: OPERATOR_USER_ID,
        reason: REASON,
      }),
    ).rejects.toBeInstanceOf(z.ZodError);

    const organizationRows = await testDb
      .select({ value: count() })
      .from(organization)
      .where(eq(organization.slug, 'bad-email-church'));
    expect(organizationRows[0]?.value).toBe(0);
  });

  it('throws NotFoundError for an unknown operator and leaves no partial Church', async () => {
    await expect(
      provisionChurch({
        db: testDb,
        churchName: 'Orphan Church',
        churchSlug: 'orphan-church',
        adminEmail: 'admin@orphan-church.test',
        operatorUserId: 'no-such-operator',
        reason: REASON,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);

    const organizationRows = await testDb
      .select({ value: count() })
      .from(organization)
      .where(eq(organization.slug, 'orphan-church'));
    expect(organizationRows[0]?.value).toBe(0);
  });
});

describe("provisionChurch's Operator Action", () => {
  beforeEach(async () => {
    await truncateAll();
    await seedOperator();
    setTestClock({ instant: NOW });
  });

  afterEach(() => {
    resetClock();
  });

  const provisionFirst = (overrides: Partial<ProvisionChurchInput> = {}) =>
    provisionChurch({
      db: testDb,
      churchName: 'First Church',
      churchSlug: 'first-church',
      adminEmail: 'admin@first-church.test',
      operatorUserId: OPERATOR_USER_ID,
      reason: REASON,
      reportRedemptionPath: false,
      ...overrides,
    });

  it('writes one record of the new Church, with its reason and no email', async () => {
    const { church, invitationId } = await provisionFirst();

    const rows = await operatorActions();
    expect(rows).toEqual([
      {
        id: expect.any(String),
        at: new Date(NOW),
        operatorId: OPERATOR_USER_ID,
        churchId: church.id,
        churchName: 'First Church',
        kind: 'church_provisioned',
        reason: REASON,
        before: {},
        after: {
          churchId: church.id,
          name: 'First Church',
          slug: 'first-church',
          invitationId,
        },
      },
    ]);
    const facts = rows.map(({ before, after }) => ({ before, after }));
    expect(JSON.stringify(facts)).not.toContain('@');
  });

  it('writes no record when the change fails after it, and no Church', async () => {
    const { invitationId } = await provisionFirst();

    // The second invitation reuses the first one's id: its insert fails last.
    await expect(
      provisionChurch({
        db: testDb,
        churchName: 'Second Church',
        churchSlug: 'second-church',
        adminEmail: 'admin@second-church.test',
        operatorUserId: OPERATOR_USER_ID,
        reason: REASON,
        invitationId,
        reportRedemptionPath: false,
      }),
    ).rejects.toThrow();

    expect(await churchesNamed('Second Church')).toBe(0);
    expect(
      (await operatorActions()).map(({ churchName }) => churchName),
    ).toEqual(['First Church']);
  });

  it.each([
    ['a blank reason', '   '],
    ['a reason over 500 characters', 'x'.repeat(501)],
  ])('creates no Church when the record cannot be written: %s', async (_case, reason) => {
    await expect(provisionFirst({ reason })).rejects.toThrow();

    expect(await churchesNamed('First Church')).toBe(0);
    const [invitations] = await testDb
      .select({ value: count() })
      .from(invitation);
    expect(invitations?.value).toBe(0);
    expect(await operatorActions()).toEqual([]);
  });

  it('keeps the record, with the Church id and name, after the Church is deleted (P3)', async () => {
    const { church } = await provisionFirst();

    await testDb.delete(organization).where(eq(organization.id, church.id));

    expect(await churchesNamed('First Church')).toBe(0);
    expect(
      (await operatorActions()).map(({ churchId, churchName }) => ({
        churchId,
        churchName,
      })),
    ).toEqual([{ churchId: church.id, churchName: 'First Church' }]);
  });

  it('keeps one record when a seed provisions the same Church again under the same record id', async () => {
    const pinned = {
      id: '0b6a8a54-8a0e-4c6e-9b1e-3f1c2d4e5a60',
      operatorActionId: '0b6a8a54-8a0e-4c6e-9b1e-3f1c2d4e5a61',
    };
    const { church } = await provisionFirst(pinned);
    await testDb.delete(organization).where(eq(organization.id, church.id));

    await provisionFirst(pinned);

    expect((await operatorActions()).map(({ id }) => id)).toEqual([
      pinned.operatorActionId,
    ]);
  });
});

describe('repairChurchInvitation', () => {
  beforeEach(async () => {
    await truncateAll();
    await seedOperator();
  });

  it('cancels the old invitation and mints a corrected one, leaving the Church untouched', async () => {
    const provisioned = await provisionChurch({
      db: testDb,
      churchName: 'Typo Church',
      churchSlug: 'typo-church',
      adminEmail: 'admni@typo-church.test',
      operatorUserId: OPERATOR_USER_ID,
      reason: REASON,
    });

    const repaired = await repairChurchInvitation({
      db: testDb,
      invitationId: provisioned.invitationId,
      newEmail: 'admin@typo-church.test',
    });

    expect(repaired.invitationId).not.toBe(provisioned.invitationId);
    expect(repaired.redemptionPath).toBe(
      `/invitations/church/${repaired.invitationId}`,
    );

    const [oldInvitation] = await testDb
      .select()
      .from(invitation)
      .where(eq(invitation.id, provisioned.invitationId));
    expect(oldInvitation?.status).toBe('canceled');

    const [newInvitation] = await testDb
      .select()
      .from(invitation)
      .where(eq(invitation.id, repaired.invitationId));
    expect(newInvitation).toMatchObject({
      organizationId: provisioned.church.id,
      email: 'admin@typo-church.test',
      status: 'pending',
      inviterId: OPERATOR_USER_ID,
    });

    const organizationRows = await testDb
      .select({ value: count() })
      .from(organization)
      .where(eq(organization.id, provisioned.church.id));
    expect(organizationRows[0]?.value).toBe(1);
  });

  it('throws NotFoundError when the invitation does not exist', async () => {
    await expect(
      repairChurchInvitation({
        db: testDb,
        invitationId: 'does-not-exist',
        newEmail: 'admin@nowhere.test',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws NotFoundError when the invitation is no longer pending', async () => {
    const provisioned = await provisionChurch({
      db: testDb,
      churchName: 'Already Redeemed Church',
      churchSlug: 'already-redeemed-church',
      adminEmail: 'admin@already-redeemed-church.test',
      operatorUserId: OPERATOR_USER_ID,
      reason: REASON,
    });

    await testDb
      .update(invitation)
      .set({ status: 'accepted' })
      .where(eq(invitation.id, provisioned.invitationId));

    await expect(
      repairChurchInvitation({
        db: testDb,
        invitationId: provisioned.invitationId,
        newEmail: 'admin@already-redeemed-church.test',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('rejects a malformed replacement email', async () => {
    const provisioned = await provisionChurch({
      db: testDb,
      churchName: 'Bad Repair Church',
      churchSlug: 'bad-repair-church',
      adminEmail: 'admni@bad-repair-church.test',
      operatorUserId: OPERATOR_USER_ID,
      reason: REASON,
    });

    await expect(
      repairChurchInvitation({
        db: testDb,
        invitationId: provisioned.invitationId,
        newEmail: 'not-an-email',
      }),
    ).rejects.toBeInstanceOf(z.ZodError);

    const [stillPending] = await testDb
      .select()
      .from(invitation)
      .where(eq(invitation.id, provisioned.invitationId));
    expect(stillPending?.status).toBe('pending');
  });
});
