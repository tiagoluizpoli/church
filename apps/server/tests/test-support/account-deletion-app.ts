import { appConfig } from '@church/app-config';
import { account, db } from '@church/db';
import { env } from '@church/env/server';
import { hashPassword } from 'better-auth/crypto';
import { expect } from 'vitest';
import { buildAccountDeletionShares } from '@/main/di/account-deletion-shares';
import { createCompositionRoot } from '@/main/di/composition-root';
import type { CompositionRoot } from '@/main/di/composition-root.types';
import { emailTemplates } from '@/main/di/email-templates';
import { notificationNamedFields } from '@/main/di/notification-kinds';
import { registerControllers } from '@/main/fastify/register-controllers';
import { createFastify } from '@/main/fastify/setup';
import { AccountDeletionLeaderNotice } from '@/modules/core/application/account-deletion-leader-notice';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import { DbChurchIdentitySnapshotter } from '@/modules/core/application/db-church-identity-snapshotter';
import type { IAccountDeletionShare } from '@/modules/core/domain/contracts/application/account-deletion-share';
import { coreNotificationRequestDataSchemas } from '@/modules/core/domain/notification-kinds';
import { DrizzleAccountDeletionRepository } from '@/modules/core/infrastructure/repositories/drizzle-account-deletion.repository';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleNamedMessageRepository } from '@/modules/core/infrastructure/repositories/drizzle-named-message.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleVolunteerTransferRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer-transfer.repository';
import { CaptureEmailSender } from '@/modules/core/infrastructure/services/capture-email-sender';
import { DrizzleMembershipSchedulingRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-membership-scheduling.repository';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import { DrizzleSchedulingAccountDeletionRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-scheduling-account-deletion.repository';
import { buildAuthenticatableUser } from '@/seeds/builders/identity';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { testDb } from '@/tests/integration/repositories/setup';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';

export const ACCOUNT_PASSWORD = 'deletion-password-123';

export interface AccountDeletionApp {
  app: FastifyTypedInstance;
  /** What the app emailed, the final email included. */
  emailSender: CaptureEmailSender;
  /** Its Timed work and outbox, for a test that runs a job or a delivery. */
  root: CompositionRoot;
  /** What the app stored: Church logos and Account photos. */
  storage: InMemoryObjectStorage;
}

export interface StartAccountDeletionAppInput {
  /** In place of the app's own, to plant a made-up Module's share. */
  accountDeletionShares?: IAccountDeletionShare[];
  /** In place of an empty in-memory store, for a test that pauses a write. */
  objectStorage?: InMemoryObjectStorage;
}

/** The production composition root over the test database, with real Better Auth sessions. */
export async function startAccountDeletionApp({
  accountDeletionShares,
  objectStorage = new InMemoryObjectStorage(),
}: StartAccountDeletionAppInput = {}): Promise<AccountDeletionApp> {
  const emailSender = new CaptureEmailSender({
    appName: 'Church',
    templates: emailTemplates,
  });
  const root = createCompositionRoot({
    objectStorage,
    emailSender,
    webShell: { publicOrigin: env.CORS_ORIGIN, readIndexHtml: async () => '' },
    ...(accountDeletionShares ? { accountDeletionShares } : {}),
  });
  const app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
    sessionGateway: root.sessionGateway,
  });
  await app.register(
    (instance) =>
      registerControllers({ app: instance, controllers: root.controllers }),
    { prefix: '/api/v1' },
  );
  await app.ready();
  return { app, emailSender, root, storage: objectStorage };
}

/** The app's own shares, over the app's database, for a test that adds one. */
export function appAccountDeletionShares(): IAccountDeletionShare[] {
  return buildAccountDeletionShares({
    accountDeletionRepository: new DrizzleAccountDeletionRepository({ db }),
    namedMessageRepository: new DrizzleNamedMessageRepository({ db }),
    cycleRepository: new DrizzleCycleRepository({ db }),
    ministryParticipationRepository: new DrizzleMinistryParticipationRepository(
      { db },
    ),
    membershipSchedulingRepository: new DrizzleMembershipSchedulingRepository({
      db,
    }),
    schedulingAccountDeletionRepository:
      new DrizzleSchedulingAccountDeletionRepository({ db }),
    config: appConfig,
    emailPreparer: new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    }),
    leaderNotice: new AccountDeletionLeaderNotice({
      volunteerTransferRepository: new DrizzleVolunteerTransferRepository({
        db,
      }),
      notifications: new ChurchNotifications({
        outboxRepository: new DrizzleOutboxRepository({ db }),
        churchIdentity: new DbChurchIdentitySnapshotter({
          churchRepository: new DrizzleChurchRepository({ db }),
          objectStorage: new InMemoryObjectStorage(),
        }),
        schemas: coreNotificationRequestDataSchemas,
        namedFields: notificationNamedFields,
      }),
    }),
  });
}

export interface SeedAccountInput {
  id: string;
  name: string;
  email: string;
}

/** A User who can sign in with `ACCOUNT_PASSWORD`. */
export async function seedAccount(person: SeedAccountInput): Promise<void> {
  await buildAuthenticatableUser({
    db: testDb,
    ...person,
    passwordHash: await hashPassword(ACCOUNT_PASSWORD),
  });
}

/** A second login account, so every marked column of `account` is filled. */
export async function seedSocialAccount({
  userId,
  marker,
}: SeedSocialAccountInput): Promise<void> {
  await testDb.insert(account).values({
    id: crypto.randomUUID(),
    accountId: `social-${marker}`,
    providerId: 'google',
    userId,
    accessToken: `access-${marker}`,
    refreshToken: `refresh-${marker}`,
    idToken: `id-${marker}`,
    scope: `scope-${marker}`,
  });
}

export interface SeedSocialAccountInput {
  userId: string;
  /** Written into each token, so a search finds what is left. */
  marker: string;
}

export interface SignInInput {
  app: FastifyTypedInstance;
  email: string;
}

/** Signs in over Better Auth; each call is another session of the person. */
export async function signIn({ app, email }: SignInInput): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/auth/sign-in/email',
    headers: {
      origin: env.CORS_ORIGIN,
      'user-agent': `agent of ${email}`,
      'x-forwarded-for': '203.0.113.7',
    },
    payload: { email, password: ACCOUNT_PASSWORD },
  });
  expect(response.statusCode, `sign-in ${email}`).toBe(200);
  return [response.headers['set-cookie'] ?? []]
    .flat()
    .map((cookie) => cookie.split(';')[0])
    .join('; ');
}

export interface AccountRequestInput {
  app: FastifyTypedInstance;
  cookie: string;
}

export function readDeletion({ app, cookie }: AccountRequestInput) {
  return app.inject({
    method: 'GET',
    url: '/api/v1/account/deletion',
    headers: { cookie, origin: env.CORS_ORIGIN },
  });
}

export interface DeleteAccountRequestInput extends AccountRequestInput {
  password?: string;
}

export function requestDeletion({
  app,
  cookie,
  password = ACCOUNT_PASSWORD,
}: DeleteAccountRequestInput) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/account/deletion',
    headers: { cookie, origin: env.CORS_ORIGIN },
    payload: { password },
  });
}
