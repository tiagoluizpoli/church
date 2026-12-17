import type { HeldRole } from '@lunalabs/permissions';
import type { BillingAccess } from '@/modules/billing/domain/permissions/billing-access';
import type { CoreAccess } from '@/modules/core/domain/permissions/core-access';
import type { PermissionQuestion } from '@/modules/core/domain/permissions/permission-question';
import type { SchedulingAccess } from '@/modules/scheduling/domain/permissions/scheduling-access';

/** Every permission of every Module, and the record each is checked against. */
export type ChurchRecords = CoreAccess['records'] &
  SchedulingAccess['records'] &
  BillingAccess['records'];

/** An Access Role of any Module, with the facts that say where it is held. */
export type ChurchHeldRole = HeldRole<
  CoreAccess['roles'] & SchedulingAccess['roles'] & BillingAccess['roles']
>;

/** Every permission of every Module with the record it is asked about. */
export type ChurchPermissionQuestion = PermissionQuestion<ChurchRecords>;
