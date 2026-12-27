import type { PermissionModule } from '@lunalabs/permissions';
import type {
  SchedulingAccess,
  SchedulingKnownAccess,
} from './scheduling-access';
import type {
  MinistryScoped,
  OwnedByVolunteer,
} from '@/modules/core/domain/permissions/core-access';

const inMinistry = ({ churchId, ministryId }: MinistryScoped) => [
  { churchId, ministryId },
];

const ownAsVolunteer = ({ churchId, volunteerId }: OwnedByVolunteer) => [
  { churchId, volunteerId },
];

/**
 * Volunteer Scheduling's permissions, and what it adds to Core's Access Roles.
 * The Owner and an Admin hold the `grant` ones already; the `fact` ones come
 * only from serving.
 */
export const schedulingPermissions: PermissionModule<
  SchedulingAccess,
  SchedulingKnownAccess
> = {
  permissions: {
    'scheduling:schedules.view': { kind: 'read', source: 'grant' },
    'scheduling:schedules.change': { kind: 'change', source: 'grant' },
    'scheduling:availability.view': { kind: 'read', source: 'grant' },
    'scheduling:availability.change': { kind: 'change', source: 'grant' },
    'scheduling:usual-setup.view': { kind: 'read', source: 'grant' },
    'scheduling:usual-setup.change': { kind: 'change', source: 'grant' },
    'scheduling:swap-requests.view': { kind: 'read', source: 'grant' },
    'scheduling:swap-requests.change': { kind: 'change', source: 'grant' },
    'scheduling:ministry-settings.change': { kind: 'change', source: 'grant' },
    'scheduling:ministry-minutes.change': { kind: 'change', source: 'grant' },
    'scheduling:own-schedule.view': { kind: 'read', source: 'fact' },
    'scheduling:own-availability.view': { kind: 'read', source: 'fact' },
    'scheduling:own-availability.change': { kind: 'change', source: 'fact' },
    'scheduling:own-swap-requests.change': { kind: 'change', source: 'fact' },
  },
  roles: {},
  holds: {
    'ministry-leader': {
      'scheduling:schedules.view': inMinistry,
      'scheduling:schedules.change': inMinistry,
      'scheduling:availability.view': inMinistry,
      'scheduling:availability.change': inMinistry,
      'scheduling:usual-setup.view': inMinistry,
      'scheduling:usual-setup.change': inMinistry,
      'scheduling:swap-requests.view': inMinistry,
      'scheduling:swap-requests.change': inMinistry,
      'scheduling:ministry-minutes.change': inMinistry,
    },
    volunteer: {
      'scheduling:own-schedule.view': ownAsVolunteer,
      'scheduling:own-availability.view': ownAsVolunteer,
      'scheduling:own-availability.change': ownAsVolunteer,
      'scheduling:own-swap-requests.change': ownAsVolunteer,
    },
  },
};
