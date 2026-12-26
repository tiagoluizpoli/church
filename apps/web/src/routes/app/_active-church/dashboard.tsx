import { createFileRoute, redirect } from '@tanstack/react-router';

// Compatibility redirect for old dashboard links; Home (`/app`) is the page.
export const Route = createFileRoute('/app/_active-church/dashboard')({
  beforeLoad: () => {
    throw redirect({ to: '/app', replace: true });
  },
});
