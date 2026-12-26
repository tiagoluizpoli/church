import { m } from '@church/i18n/messages';
import { useQueryClient } from '@tanstack/react-query';
import { type NavigateOptions, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { authClient } from '@/lib/auth-client';
import { clearMyScheduleCache } from '@/shared/utils/my-schedule-storage';
import { clearNotificationCache } from '@/shared/utils/notification-storage';
import { postSignedOut } from '@/shared/utils/sign-out-broadcast';

interface SignOutInput {
  to?: NavigateOptions['to'];
  search?: NavigateOptions['search'];
}

export function useSignOut() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  return async ({ to = '/login', search }: SignOutInput = {}) => {
    // An unreachable server rejects; a refusal resolves with an error. Either way the
    // person is still signed in, so say so and leave "Sair" to try again.
    try {
      const result = await authClient.signOut({
        fetchOptions: {
          onSuccess: async () => {
            // Leave the signed-in pages first: clearing while they are mounted
            // refetches their queries without a session, toasting 401s.
            await navigate({ to, search });
            queryClient.clear();
            clearNotificationCache();
            clearMyScheduleCache();
            postSignedOut();
          },
        },
      });
      if (result?.error) toast.error(m.sign_out_failed());
    } catch {
      toast.error(m.sign_out_failed());
    }
  };
}
