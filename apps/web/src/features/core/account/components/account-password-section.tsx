import { m } from '@church/i18n/messages';
import { useMutation } from '@tanstack/react-query';
import { KeyRound } from 'lucide-react';
import type {
  AccountPasswordSectionProps,
  PasswordLinkError,
} from './account-page.types';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useMediaQuery } from '@/hooks/use-media-query';
import { authClient } from '@/lib/auth-client';

const MOBILE_QUERY = '(max-width: 767px)';
const TITLE_ID = 'account-password-title';
const TOO_MANY_REQUESTS = 429;

/**
 * Sends the "Esqueceu a senha?" e-mail to the signed-in person: the address is
 * the session's, and Better Auth limits the repeats (#2060).
 */
export function AccountPasswordSection({ email }: AccountPasswordSectionProps) {
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const request = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.requestPasswordReset({
        email,
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
    },
    meta: { showsOwnError: true },
  });
  const { isPending, isSuccess, error } = request;
  const tooMany =
    (error as PasswordLinkError | null)?.status === TOO_MANY_REQUESTS;

  return (
    <section
      aria-labelledby={TITLE_ID}
      className="surface-panel workspace-panel-lg space-y-5"
    >
      <div className="workspace-section-header">
        <h2 id={TITLE_ID} className="workspace-section-title">
          {m.account_password_title()}
        </h2>
        <p className="workspace-section-description">
          {m.account_password_description()}
        </p>
      </div>
      <div className="space-y-3">
        <Button
          type="button"
          variant="outline"
          size={isMobile ? 'touch' : 'default'}
          // Stays focusable while it sends, so the keyboard keeps its place.
          disabled={isPending}
          focusableWhenDisabled
          className="aria-disabled:opacity-50"
          onClick={() => request.mutate()}
        >
          {isPending ? <Spinner /> : <KeyRound aria-hidden />}
          {isPending ? m.account_password_sending() : m.account_password_send()}
        </Button>
        {isSuccess ? (
          <p role="status" className="break-words text-sm">
            {m.account_password_sent({ email })}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {tooMany
              ? m.account_password_too_many()
              : m.account_password_failed()}
          </p>
        ) : null}
      </div>
    </section>
  );
}
