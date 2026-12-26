import { createFileRoute, Outlet } from '@tanstack/react-router';
import { TemplateManagerCard } from '@/features/core/calendar/components/planning-admin/template-manager-card';

export const Route = createFileRoute(
  '/app/_active-church/_planning-admin/event-templates',
)({
  component: TemplateLibraryRoute,
});

/** The list stays mounted under the create and edit dialogs (`new`, `$templateId`). */
function TemplateLibraryRoute() {
  return (
    <>
      <TemplateManagerCard />
      <Outlet />
    </>
  );
}
