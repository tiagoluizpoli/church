import { createFileRoute, redirect } from '@tanstack/react-router';

/** Kept for links already out: its content is a part of Configurações now. */
export const Route = createFileRoute(
  '/app/_active-church/ministries/$ministryId/event-groups',
)({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: '/app/ministries/$ministryId/settings/scheduling',
      params,
      search: true,
      hash: 'export',
      replace: true,
    });
  },
});
