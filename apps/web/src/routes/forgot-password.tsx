import { createFileRoute, redirect } from '@tanstack/react-router';
import { AuthShell } from '@/components/auth-shell';
import ForgotPasswordForm from '@/components/forgot-password-form';
import { authClient } from '@/lib/auth-client';

export const Route = createFileRoute('/forgot-password')({
  component: RouteComponent,
  // As on /login: a signed-in person goes on into the app. /reset-password stays open,
  // because its e-mailed link may belong to another account.
  gcTime: 0,
  loader: async () => {
    const session = await authClient.getSession();
    if (session.data) throw redirect({ to: '/app' });
  },
});

function RouteComponent() {
  return (
    <AuthShell>
      <ForgotPasswordForm />
    </AuthShell>
  );
}
