import type {
  CoreAccess,
  MinistryScoped,
  OwnedByVolunteer,
} from '@/modules/core/domain/permissions/core-access';

/** Scheduling's permissions, and the record each one is checked against. */
export interface SchedulingPermissionRecords {
  'scheduling:schedules.view': MinistryScoped;
  'scheduling:schedules.change': MinistryScoped;
  'scheduling:availability.view': MinistryScoped;
  'scheduling:availability.change': MinistryScoped;
  'scheduling:usual-setup.view': MinistryScoped;
  'scheduling:usual-setup.change': MinistryScoped;
  'scheduling:swap-requests.view': MinistryScoped;
  'scheduling:swap-requests.change': MinistryScoped;
  'scheduling:ministry-settings.change': MinistryScoped;
  'scheduling:own-schedule.view': OwnedByVolunteer;
  'scheduling:own-availability.view': OwnedByVolunteer;
  'scheduling:own-availability.change': OwnedByVolunteer;
  'scheduling:own-swap-requests.change': OwnedByVolunteer;
}

export interface SchedulingAccess {
  records: SchedulingPermissionRecords;
  /** Scheduling owns no Access Role: it adds to Core's. */
  roles: Record<never, never>;
}

/** What Scheduling may name: its own permissions and Core's. */
export interface SchedulingKnownAccess {
  records: SchedulingPermissionRecords & CoreAccess['records'];
  roles: CoreAccess['roles'];
}
