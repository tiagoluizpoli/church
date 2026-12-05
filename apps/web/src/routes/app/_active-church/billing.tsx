// PROTOTYPE (#1308 Module and billing screens): throwaway, lives only on prototype/1308-module-billing-screens.
import { createFileRoute } from '@tanstack/react-router';
import { BillingPagePrototype } from '@/features/billing/components/billing-page.prototype';

export const Route = createFileRoute('/app/_active-church/billing')({
  component: BillingPagePrototype,
});
