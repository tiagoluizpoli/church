import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  addChurchMember,
  type ChurchRecord,
  createDb,
  findChurchBySlug,
  grantMinistryLeader,
  ministry,
  ministryMembership,
  ministrySchedulingSettings,
  user,
  volunteer,
} from '@church/db';
import { SystemInitializationInputSchema } from '@church/db/schemas/system-initialization';
import { nowAsDate } from '@lunalabs/time';
import { and, eq, type InferSelectModel, isNull } from 'drizzle-orm';
import { ensurePlatformOperator } from './ensure-platform-operator';
import { provisionChurch } from './provision-church';
import { SCHEDULING_SERVES_NEW_MINISTRIES } from '@/modules/scheduling/application/scheduling-served-module';

const db = createDb();

interface RunInitSystemInput {
  seedPath: string;
}

export interface RunInitSystemResult {
  church: ChurchRecord;
  user: InferSelectModel<typeof user>;
  volunteer: InferSelectModel<typeof volunteer>;
  ministry: InferSelectModel<typeof ministry>;
}

export async function runInitSystem({
  seedPath,
}: RunInitSystemInput): Promise<RunInitSystemResult> {
  console.log('🚀 Initializing Church system...');

  const rawData = JSON.parse(readFileSync(seedPath, 'utf-8'));
  const seedData = SystemInitializationInputSchema.parse(rawData);

  console.log(
    `📍 Using seed data: ${seedData.churchName} (${seedData.churchSlug})`,
  );

  return await db.transaction(async (tx) => {
    // 1. Ensure Church exists — an `organization` row plus its extension row.
    let church = await findChurchBySlug({ db: tx, slug: seedData.churchSlug });

    if (!church) {
      console.log(`Creating church: ${seedData.churchName}`);
      // Church Provisioning, as the local stand-in Platform Operator.
      const operator = await ensurePlatformOperator({ db: tx });
      const provisioned = await provisionChurch({
        db: tx,
        churchName: seedData.churchName,
        churchSlug: seedData.churchSlug,
        adminEmail: seedData.adminEmail,
        operatorUserId: operator.id,
        reason: 'Local init-system',
      });
      church = provisioned.church;
    } else {
      console.log(`Church already exists: ${seedData.churchSlug}`);
    }

    // 2. Ensure User exists
    let adminUser = await tx.query.user.findFirst({
      where: eq(user.email, seedData.adminEmail),
    });

    if (!adminUser) {
      console.log(`Creating user: ${seedData.adminEmail}`);
      const [newUser] = await tx
        .insert(user)
        .values({
          id: crypto.randomUUID(),
          email: seedData.adminEmail,
          name: seedData.adminEmail.split('@')[0] ?? 'Admin',
          emailVerified: true,
        })
        .returning();

      if (!newUser) throw new Error('Failed to create user');
      adminUser = newUser;
    } else {
      console.log(`User already exists: ${seedData.adminEmail}`);
    }

    // 2b. Church Membership is what grants access to the Church, independently
    // of the Volunteer profile created below.
    await addChurchMember({
      db: tx,
      churchId: church.id,
      userId: adminUser.id,
      accessLevel: 'admin',
    });

    // 3. Ensure Volunteer exists for user
    let userVolunteer = await tx.query.volunteer.findFirst({
      where: and(
        eq(volunteer.userId, adminUser.id),
        eq(volunteer.churchId, church.id),
        isNull(volunteer.leftAt),
      ),
    });

    if (!userVolunteer) {
      console.log(`Creating volunteer for user: ${adminUser.email}`);
      const [newVolunteer] = await tx
        .insert(volunteer)
        .values({
          userId: adminUser.id,
          churchId: church.id,
          status: 'active',
        })
        .returning();

      if (!newVolunteer) throw new Error('Failed to create volunteer');
      userVolunteer = newVolunteer;
    }

    // 4. Ensure "Administration" ministry exists
    let adminMinistry = await tx.query.ministry.findFirst({
      where: and(
        eq(ministry.name, 'Administration'),
        eq(ministry.churchId, church.id),
      ),
    });

    if (!adminMinistry) {
      console.log('Creating "Administration" ministry');
      const [newMinistry] = await tx
        .insert(ministry)
        .values({
          name: 'Administration',
          churchId: church.id,
        })
        .returning();

      if (!newMinistry) throw new Error('Failed to create ministry');
      // Every Ministry has Scheduling's part, as Ministry creation writes it.
      await tx.insert(ministrySchedulingSettings).values({
        ministryId: newMinistry.id,
        churchId: church.id,
        stopRequestedAt: SCHEDULING_SERVES_NEW_MINISTRIES ? null : nowAsDate(),
      });
      adminMinistry = newMinistry;
    }

    // 5. Link Volunteer to Ministry as LEADER
    const link = await tx.query.ministryMembership.findFirst({
      where: and(
        eq(ministryMembership.ministryId, adminMinistry.id),
        eq(ministryMembership.volunteerId, userVolunteer.id),
      ),
    });

    if (!link) {
      console.log('Promoting volunteer to LEADER of Administration');
      await tx.insert(ministryMembership).values({
        churchId: church.id,
        ministryId: adminMinistry.id,
        volunteerId: userVolunteer.id,
      });
      await grantMinistryLeader({
        db: tx,
        churchId: church.id,
        ministryId: adminMinistry.id,
        userId: adminUser.id,
      });
    }

    return {
      church,
      user: adminUser,
      volunteer: userVolunteer,
      ministry: adminMinistry,
    };
  });
}

if (import.meta.main) {
  const seedPath = join(process.cwd(), 'seed-data.json');
  runInitSystem({ seedPath })
    .then(() => {
      console.log('✅ System initialized successfully.');
      process.exit(0);
    })
    .catch((error) => {
      console.error('❌ Initialization failed:', error);
      process.exit(1);
    });
}
