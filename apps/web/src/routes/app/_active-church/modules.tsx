// PROTOTYPE (#1308 Module and billing screens): throwaway, lives only on prototype/1308-module-billing-screens.
import { createFileRoute } from '@tanstack/react-router';
import { ModulesPagePrototype } from '@/features/billing/components/modules-page.prototype';

export const Route = createFileRoute('/app/_active-church/modules')({
  component: ModulesPagePrototype,
});
