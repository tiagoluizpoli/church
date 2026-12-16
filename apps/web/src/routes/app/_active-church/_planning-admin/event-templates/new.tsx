import { createFileRoute } from '@tanstack/react-router';
import { TemplateCreateDialog } from '@/features/core/calendar/components/planning-admin/template-create-dialog';

export const Route = createFileRoute(
  '/app/_active-church/_planning-admin/event-templates/new',
)({
  component: TemplateCreateDialog,
});
