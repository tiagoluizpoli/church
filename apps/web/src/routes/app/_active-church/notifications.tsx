// PROTOTYPE (#1411): the page renders the prototype variants; the real inbox wiring returns with the spec.
import { createFileRoute } from '@tanstack/react-router';
import { NotificationsPagePrototype } from '@/features/notifications/components/notifications.prototype';

export const Route = createFileRoute('/app/_active-church/notifications')({
  component: NotificationsPagePrototype,
});
