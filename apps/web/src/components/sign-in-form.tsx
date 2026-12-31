import { m } from '@church/i18n/messages';
import { useForm } from '@tanstack/react-form';
import { Link, useNavigate } from '@tanstack/react-router';
import { CircleAlert, Loader2 } from 'lucide-react';
import { useState } from 'react';
import z from 'zod';
import { PasswordInput } from '@/components/password-input';
import type {
  FieldErrorsProps,
  SignInFormProps,
} from '@/components/sign-in-form.types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { authClient } from '@/lib/auth-client';
import { authErrorMessage } from '@/lib/auth-error-message';
import { DocumentTitle } from '@/shared/hooks/use-document-title';

const NOTICES = {
  'password-changed': () => m.password_recovery_password_changed(),
  'account-deleted': () => m.account_deleted_notice(),
  'session-expired': () => m.auth_session_expired_notice(),
};

export default function SignInForm({
  onSwitchToSignUp,
  redirectTo,
  notice,
}: SignInFormProps) {
  const navigate = useNavigate({
    from: '/',
  });
  const [authError, setAuthError] = useState<string>();

  const form = useForm({
    defaultValues: {
      email: '',
      password: '',
    },
    onSubmit: async ({ value }) => {
      setAuthError(undefined);
      await authClient.signIn.email(
        {
          email: value.email,
          password: value.password,
        },
        {
          // Arriving in the app is the confirmation; no toast.
          onSuccess: () => {
            navigate({
              href: redirectTo ?? '/app',
            });
          },
          onError: (error) => {
            setAuthError(authErrorMessage({ error: error.error }));
          },
        },
      );
    },
    validators: {
      onSubmit: z.object({
        email: z.email(m.password_recovery_invalid_email()),
        password: z.string().min(1, m.auth_password_required()),
      }),
    },
  });

  return (
    <div className="w-full">
      <DocumentTitle name={m.auth_sign_in_title()} />
      <h1 className="text-balance font-bold text-2xl tracking-tight md:text-[1.75rem]">
        {m.auth_sign_in_title()}
      </h1>
      <p className="mt-2 mb-8 text-pretty text-muted-foreground text-sm leading-relaxed">
        {m.auth_sign_in_invitation_only()}
      </p>

      {notice ? (
        <p
          role="status"
          className="surface-subtle mb-6 px-3 py-2.5 text-foreground text-sm"
        >
          {NOTICES[notice]()}
        </p>
      ) : null}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          form.handleSubmit();
        }}
        className="space-y-5"
        noValidate
      >
        <div>
          <form.Field name="email">
            {(field) => (
              <div className="space-y-2">
                <Label htmlFor={field.name}>
                  {m.password_recovery_email_label()}
                </Label>
                <Input
                  id={field.name}
                  name={field.name}
                  type="email"
                  autoComplete="username"
                  inputMode="email"
                  className="md:text-sm"
                  aria-invalid={field.state.meta.errors.length > 0}
                  aria-describedby={`${field.name}-error`}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
                <FieldErrors
                  id={`${field.name}-error`}
                  errors={field.state.meta.errors}
                />
              </div>
            )}
          </form.Field>
        </div>

        <div>
          <form.Field name="password">
            {(field) => (
              <div className="space-y-2">
                <Label htmlFor={field.name}>{m.auth_password_label()}</Label>
                <PasswordInput
                  id={field.name}
                  name={field.name}
                  autoComplete="current-password"
                  aria-invalid={field.state.meta.errors.length > 0}
                  aria-describedby={`${field.name}-error`}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
                <FieldErrors
                  id={`${field.name}-error`}
                  errors={field.state.meta.errors}
                />
              </div>
            )}
          </form.Field>
        </div>

        <div className="-mt-1 text-right max-md:flex max-md:justify-end">
          <Link
            to="/forgot-password"
            className="text-muted-foreground text-sm underline decoration-muted-foreground/40 underline-offset-4 transition-colors hover:text-foreground hover:decoration-current max-md:inline-flex max-md:min-h-11 max-md:items-center"
          >
            {m.password_recovery_forgot_link()}
          </Link>
        </div>

        <form.Subscribe
          selector={(state) => ({
            canSubmit: state.canSubmit,
            isSubmitting: state.isSubmitting,
          })}
        >
          {({ canSubmit, isSubmitting }) => (
            <div className="space-y-3 pt-1">
              {authError && (
                <p
                  role="alert"
                  className="flex items-start gap-2 text-destructive text-sm"
                >
                  <CircleAlert
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0"
                  />
                  {authError}
                </p>
              )}
              <Button
                type="submit"
                className="w-full"
                disabled={!canSubmit || isSubmitting}
              >
                {isSubmitting && (
                  <Loader2
                    aria-hidden="true"
                    className="size-4 animate-spin motion-reduce:animate-none"
                  />
                )}
                {isSubmitting
                  ? m.auth_sign_in_submitting()
                  : m.auth_sign_in_submit()}
              </Button>
            </div>
          )}
        </form.Subscribe>
      </form>

      {onSwitchToSignUp && (
        <div className="mt-4 text-center">
          <Button variant="link" onClick={onSwitchToSignUp}>
            {m.auth_sign_in_switch_to_sign_up()}
          </Button>
        </div>
      )}
    </div>
  );
}

function FieldErrors({ id, errors }: FieldErrorsProps) {
  return (
    <div id={id}>
      {errors.map((error) => (
        <p key={error?.message} className="text-destructive text-sm">
          {error?.message}
        </p>
      ))}
    </div>
  );
}
