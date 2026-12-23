import { appConfig } from '@church/app-config';
import { describe, expect, it, vi } from 'vitest';
import { buildNotificationKinds } from '@/main/di/build-notification-kinds';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { coreNotificationRequestDataSchemas } from '@/modules/core/domain/notification-kinds';
import { schedulingNotificationRequestDataSchemas } from '@/modules/scheduling/domain/scheduling-notification-kinds';

const ON = ChurchId.from('00000000-0000-4000-8000-000000000001');
const OFF = ChurchId.from('00000000-0000-4000-8000-000000000002');

const listOn = vi.fn(async ({ churchId }: { churchId: ChurchId }) =>
  churchId === ON ? ['scheduling'] : [],
);

const kinds = buildNotificationKinds({
  config: appConfig,
  webBaseUrl: 'https://app.test',
  churchModuleRepository: { listOn },
} as never);

const isWanted = (kind: string, churchId: ChurchId) =>
  kinds
    .notificationKind({ kind })
    ?.isStillWanted?.({ to: { churchId, userId: UserId.from('ana') } });

describe("a registered kind's answer to whether it is still wanted", () => {
  it.each(
    Object.keys(schedulingNotificationRequestDataSchemas),
  )('%s: only while Volunteer Scheduling is on in the Church it was queued for', async (kind) => {
    expect(await isWanted(kind, ON)).toBe(true);
    expect(await isWanted(kind, OFF)).toBe(false);
  });

  it.each(
    Object.keys(coreNotificationRequestDataSchemas),
  )('%s, a kind of Core: never asked', (kind) => {
    const handler = kinds.notificationKind({ kind });
    expect(handler).toBeDefined();
    expect(handler?.isStillWanted).toBeUndefined();
  });
});
