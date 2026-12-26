import { type AppConfig, appConfig } from '@church/app-config';
import { addMilliseconds, now, toDate } from '@lunalabs/time';
import { notificationNamedFields } from '@/main/di/notification-kinds';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import type { ChurchIdentitySnapshotter } from '@/modules/core/domain/contracts/application/church-identity-snapshotter';
import type { MintMinistryInvitationInput } from '@/modules/core/domain/contracts/application/ministry-invitation-manager';
import type { MinistryInvitation } from '@/modules/core/domain/entities/ministry-invitation';
import { coreNotificationRequestDataSchemas } from '@/modules/core/domain/notification-kinds';
import { normalizeInvitationEmail } from '@/modules/core/domain/services/invitations/normalize-invitation-email';
import { DrizzleMinistryInvitationRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry-invitation.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { nullChurchIdentity } from '@/tests/test-support/church-identity-snapshotter';

export interface StoreMemberInvitationInput
  extends Omit<MintMinistryInvitationInput, 'actor'> {
  db: AnyDrizzleDb;
  config?: AppConfig;
  /** Freezes the Church identity into the Notification, as the mint did. */
  churchIdentity?: ChurchIdentitySnapshotter;
}

/**
 * Writes what minting for an existing Church Member stored before Ministry
 * Invitations became paired-only (ADR-0019): an unpaired invitation and its
 * `ministry_invitation` Notification. Such rows can still exist, so suites
 * that drain, list or redeem them build them here instead of minting.
 */
export async function storeMemberInvitation({
  db,
  config = appConfig,
  churchIdentity = nullChurchIdentity,
  churchId,
  ministryId,
  inviterId,
  email,
  ministryAccessLevel,
  roleIds,
}: StoreMemberInvitationInput): Promise<MinistryInvitation> {
  const repo = new DrizzleMinistryInvitationRepository({ db, config });
  const outboxRepository = new DrizzleOutboxRepository({ db });
  const notifications = new ChurchNotifications({
    schemas: coreNotificationRequestDataSchemas,
    outboxRepository,
    churchIdentity,
    namedFields: notificationNamedFields,
  });
  return new DrizzleUnitOfWork({ db }).run(async (tx) => {
    const inviteeUserId = await repo.findChurchMemberByEmail({
      churchId,
      email: normalizeInvitationEmail({ email }),
      tx,
    });
    if (!inviteeUserId) throw new Error(`${email} is not a Church Member`);
    const invitation = await repo.create({
      churchId,
      ministryId,
      ministryAccessLevel,
      inviterId,
      inviteeUserId,
      roleIds: [...new Set(roleIds)],
      expiresAt: toDate({
        instant: addMilliseconds({
          instant: now(),
          milliseconds: config.ministryInvitation.ttlMs,
        }),
      }),
      tx,
    });
    await notifications.enqueue({
      tx,
      kind: 'ministry_invitation',
      to: [{ userId: inviteeUserId, churchId }],
      data: { ministryInvitationId: invitation.id },
    });
    return invitation;
  });
}
