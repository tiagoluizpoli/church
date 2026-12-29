import { createFileRoute, redirect } from '@tanstack/react-router';

/** Kept for links already out: its content is in Configurações now. */
export const Route = createFileRoute(
  '/app/_active-church/ministries/$ministryId/usual-setup/$blockId',
)({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: '/app/ministries/$ministryId/settings/scheduling/$blockId',
      params,
      search: true,
      replace: true,
    });
  },
});
