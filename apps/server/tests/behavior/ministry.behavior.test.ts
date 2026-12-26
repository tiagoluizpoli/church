import {
  db,
  ministry,
  ministryMembership,
  organization,
  user,
  volunteer,
} from '@church/db';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DbMinistryManager } from '@/modules/core/application/db-ministry-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DbUsualSetupManager } from '@/modules/scheduling/application/db-usual-setup-manager';
import { DrizzleMinistrySchedulingSettingsRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-scheduling-settings.repository';
import { buildChurch } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { buildMinistry } from '@/seeds/builders/ministry';
import {
  buildMinistryMembership,
  buildVolunteer,
} from '@/seeds/builders/volunteer';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { leaderAccess } from '@/tests/test-support/list-access';
import { buildDrizzleServedModules } from '@/tests/test-support/served-modules';

const CHURCH = ChurchId.from('11111111-1111-1111-1111-111111111111');
const LEADER_VOL = VolunteerId.from('aaaa0001-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
const NON_LEADER_VOL = VolunteerId.from('bbbb0002-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
const MINISTRY_A = 'cccc0001-cccc-cccc-cccc-cccccccccccc';
const MINISTRY_B = 'dddd0002-dddd-dddd-dddd-dddddddddddd';
const MV_LEADER_A = 'eeee0001-eeee-eeee-eeee-eeeeeeeeeeee';
const MV_MEMBER_B = 'ffff0002-ffff-ffff-ffff-ffffffffffff';

async function truncate() {
  await db.delete(ministryMembership);
  await db.delete(volunteer);
  await db.delete(ministry);
  // Delete the organization, not the church extension row: cascading from the
  // extension leaves the organization and its members behind.
  await db.delete(organization).where(sql`id = ${CHURCH}`);
  await db.delete(user).where(sql`id IN ('user-leader-1', 'user-member-2')`);
}

beforeAll(async () => {
  await truncate();

  await buildChurch({
    db,
    id: CHURCH,
    name: 'Behavior Test Church',
    slug: 'behavior-test-church',
    timezone: 'America/New_York',
  });

  await buildUser({
    db,
    id: 'user-leader-1',
    name: 'Leader One',
    email: 'leader1@test.test',
    emailVerified: false,
  });
  await buildUser({
    db,
    id: 'user-member-2',
    name: 'Member Two',
    email: 'member2@test.test',
    emailVerified: false,
  });

  await buildMinistry({
    db,
    id: MINISTRY_A,
    churchId: CHURCH,
    name: 'Worship',
  });
  await buildMinistry({
    db,
    id: MINISTRY_B,
    churchId: CHURCH,
    name: 'Kids',
  });

  await buildVolunteer({
    db,
    id: LEADER_VOL,
    churchId: CHURCH,
    userId: 'user-leader-1',
  });
  await buildVolunteer({
    db,
    id: NON_LEADER_VOL,
    churchId: CHURCH,
    userId: 'user-member-2',
  });

  await buildMinistryMembership({
    db,
    id: MV_LEADER_A,
    churchId: CHURCH,
    volunteerId: LEADER_VOL,
    ministryId: MINISTRY_A,
    ministryAccessLevel: 'leader',
    roleIds: [],
    teams: [],
  });
  await buildMinistryMembership({
    db,
    id: MV_MEMBER_B,
    churchId: CHURCH,
    volunteerId: NON_LEADER_VOL,
    ministryId: MINISTRY_B,
    ministryAccessLevel: 'volunteer',
    roleIds: [],
    teams: [],
  });
});

afterAll(async () => {
  await truncate();
});

describe('DbMinistryManager.listVisible (T032)', () => {
  const manager = new DbMinistryManager({
    ministryRepo: new DrizzleMinistryRepository({ db: db, reviewAnswers: [] }),
    invitationRepo: {} as never,
    churchAccessRepository: {} as never,
    unitOfWork: new DrizzleUnitOfWork({ db }),
    sectorRepo: {} as never,
    roleRepo: {} as never,
    servedModules: buildDrizzleServedModules({ db }),
  });

  const ledBy = (ministryIds: MinistryId[]) => ({
    access: leaderAccess({ churchId: CHURCH, ministryIds }),
    permission: 'core:ministries.view',
  });

  it('returns only the Ministries the caller leads', async () => {
    const result = await manager.listVisible({
      visibleTo: ledBy([MinistryId.from(MINISTRY_A)]),
      churchId: CHURCH,
    });
    expect(result).toHaveLength(1);
    expect(result[0]?.name).toBe('Worship');
  });

  it('returns nothing, never every Ministry, to a caller who leads none', async () => {
    const result = await manager.listVisible({
      visibleTo: ledBy([]),
      churchId: CHURCH,
    });
    expect(result).toHaveLength(0);
  });

  it('does not cross church boundaries', async () => {
    const otherChurch = ChurchId.from('22222222-2222-2222-2222-222222222222');
    const result = await manager.listVisible({
      visibleTo: ledBy([MinistryId.from(MINISTRY_A)]),
      churchId: otherChurch,
    });
    expect(result).toHaveLength(0);
  });
});

describe('DbUsualSetupManager.setDefaultDirection', () => {
  const manager = new DbUsualSetupManager({
    eventTemplateRepository: {} as never,
    ministryRepository: new DrizzleMinistryRepository({
      db,
      reviewAnswers: [],
    }),
    ministrySchedulingSettingsRepository:
      new DrizzleMinistrySchedulingSettingsRepository({ db }),
    unitOfWork: new DrizzleUnitOfWork({ db }),
    usualSetupRepository: {} as never,
    usuallyServesRepository: {} as never,
    participationReader: {} as never,
  });

  it('updates the ministry default direction', async () => {
    const updated = await manager.setDefaultDirection({
      churchId: CHURCH,
      ministryId: MinistryId.from(MINISTRY_A),
      defaultDirection: 'all_in',
    });

    expect(updated.defaultDirection).toBe('all_in');
  });
});
