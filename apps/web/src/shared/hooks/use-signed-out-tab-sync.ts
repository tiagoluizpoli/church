import * as React from 'react';
import { clearMyScheduleCache } from '@/shared/utils/my-schedule-storage';
import { clearNotificationCache } from '@/shared/utils/notification-storage';
import { reloadInto } from '@/shared/utils/reload-into';
import { subscribeToSignOut } from '@/shared/utils/sign-out-broadcast';

/**
 * Another tab signed out or deleted the account: leave the signed-in pages at
 * once with a full page load, which drops the memory and every request under
 * way. Storage is cleared again in case a request here wrote it after the
 * other tab cleared it.
 */
export function useSignedOutTabSync(): void {
  React.useEffect(
    () =>
      subscribeToSignOut({
        onSignedOut: () => {
          clearNotificationCache();
          clearMyScheduleCache();
          reloadInto({ destination: '/login' });
        },
      }),
    [],
  );
}
