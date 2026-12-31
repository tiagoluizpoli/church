/**
 * The route ids of Volunteer Scheduling's screens, for what the shell says
 * about them all (the read-only line). A test finds the screens from the code
 * and fails for one this list leaves out.
 */
const SCHEDULING_SCREEN_PREFIXES = [
  '/app/_active-church/schedules',
  '/app/_active-church/my-schedule',
  '/app/_active-church/availability',
  '/app/_active-church/ministries/$ministryId/settings/scheduling',
  '/app/_active-church/ministries/$ministryId/settings_/scheduling',
] as const;

interface IsSchedulingScreenInput {
  routeId: string;
}

export function isSchedulingScreen({
  routeId,
}: IsSchedulingScreenInput): boolean {
  return SCHEDULING_SCREEN_PREFIXES.some((prefix) =>
    routeId.startsWith(prefix),
  );
}
