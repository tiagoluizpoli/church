// PROTOTYPE (#1497 Granting Access Roles): throwaway, lives only on prototype/1497-access-roles.
import { createFileRoute } from '@tanstack/react-router';
import { AccessRolesPagePrototype } from '@/features/people/components/access-roles-page.prototype';

export const Route = createFileRoute('/app/_active-church/access-roles')({
  component: AccessRolesPagePrototype,
});
