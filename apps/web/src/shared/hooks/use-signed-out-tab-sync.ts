import * as React from 'react';
import { clearMyScheduleCache } from '@/shared/utils/my-schedule-storage';
import { clearNotificationCache } from '@/shared/utils/notification-storage';
import { reloadInto } from '@/shared/utils/reload-into';
import { subscribeToSignOut } from '@/shared/utils/sign-out-broadcast';

/**
 * Another tab signed out or deleted the account: answers true, so the caller
 * takes the signed-in pages away, and then loads the sign-in page anew. With
 * the pages gone, no editor's leave guard can hold the load, and the full load
 * drops the memory and every request under way. Storage is cleared again in
 * case a request here wrote it after the other tab cleared it.
 */
export function useSignedOutTabSync(): boolean {
  const [signedOutElsewhere, setSignedOutElsewhere] = React.useState(false);

  React.useEffect(
    () =>
      subscribeToSignOut({
        onSignedOut: () => {
          clearNotificationCache();
          clearMyScheduleCache();
          setSignedOutElsewhere(true);
        },
      }),
    [],
  );

  // After the render that unmounted the pages, so their guards are gone.
  React.useEffect(() => {
    if (signedOutElsewhere) reloadInto({ destination: '/login' });
  }, [signedOutElsewhere]);

  return signedOutElsewhere;
}
