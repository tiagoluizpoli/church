import { vi } from 'vitest';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { RequestSchemas } from '@/modules/core/domain/notification-kinds';

/** Records `notifications.enqueue` calls for manager tests that do not need the outbox. */
export function createChurchNotificationsSpy() {
  const spy = {
    enqueue: vi.fn<IChurchNotifications<RequestSchemas>['enqueue']>(),
  };
  spy.enqueue.mockResolvedValue(undefined);
  return spy satisfies IChurchNotifications<RequestSchemas>;
}
