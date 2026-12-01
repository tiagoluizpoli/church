import { isActiveAssignment } from '../scheduling-rules';
import { isStaffedEventTimeBlock, shiftVerdict } from '../shift-verdict';
import type {
  CountCoveredPlacesInput,
  CycleCountsSummary,
  CycleStaffingSummary,
  StaffingStatusClasses,
  StaffingStatusClassesInput,
  SummarizeCycleCountsInput,
  SummarizeCycleStaffingInput,
} from './cycle-builder-staffing.utils.types';

/** Overstaffing one Sector cannot fill a different Sector's places. */
export function countCoveredPlaces({
  requirements,
  assignments,
}: CountCoveredPlacesInput): number {
  const activeByRequirement = new Map<string, number>();
  for (const assignment of assignments) {
    if (!isActiveAssignment(assignment)) continue;
    const { shiftRequirementId } = assignment;
    const activeCount = activeByRequirement.get(shiftRequirementId) ?? 0;
    activeByRequirement.set(shiftRequirementId, activeCount + 1);
  }
  return requirements.reduce((covered, requirement) => {
    const activeCount = activeByRequirement.get(requirement.id) ?? 0;
    const coveredCount = Math.min(requirement.peopleNeeded, activeCount);
    return covered + coveredCount;
  }, 0);
}

/**
 * The one number a coordinator building a 40-assignment schedule never had: how
 * much of the cycle is done. Counted over *staffed* time blocks only — a time block this
 * ministry is not serving, or one cancelled, asks for nobody, so counting it
 * would make the denominator lie (B-4).
 */
export function summarizeCycleStaffing({
  data,
  openAt,
}: SummarizeCycleStaffingInput): CycleStaffingSummary {
  let filled = 0;
  let covered = 0;
  let required = 0;
  for (const event of data.events) {
    for (const eventTimeBlock of event.eventTimeBlocks) {
      if (!isStaffedEventTimeBlock(eventTimeBlock)) continue;
      for (const shift of eventTimeBlock.shifts) {
        if (
          openAt &&
          shiftVerdict({ shift, currentInstant: openAt }) === 'started'
        )
          continue;
        const coveredPlaces = countCoveredPlaces(shift);
        covered += coveredPlaces;
        filled += shift.assignedCount;
        required += shift.peopleNeeded;
      }
    }
  }
  return {
    filled,
    coveredPlaces: covered,
    required,
    percent: required === 0 ? 0 : Math.round((covered / required) * 100),
  };
}

/**
 * The plain inventory counters (Planning and Prepare's headers both carry
 * these) that the staffing percentage alone doesn't answer: how many events,
 * time blocks, and shifts this cycle actually has.
 */
export function summarizeCycleCounts({
  data,
  assignedCount,
}: SummarizeCycleCountsInput): CycleCountsSummary {
  let eventTimeBlockCount = 0;
  let shiftCount = 0;
  for (const event of data.events) {
    for (const eventTimeBlock of event.eventTimeBlocks) {
      if (!isStaffedEventTimeBlock(eventTimeBlock)) continue;
      eventTimeBlockCount += 1;
      shiftCount += eventTimeBlock.shifts.length;
    }
  }
  return {
    eventCount: data.events.length,
    eventTimeBlockCount,
    shiftCount,
    assignedCount,
  };
}

/** Same green/amber/destructive semantic palette used for volunteer
 * availability elsewhere in the builder (assignment-picker.tsx,
 * suggestion-list.tsx) — reused so a staffing status reads at a glance instead
 * of requiring the leader to read every percentage. A date with no
 * requirements yet (no events, or events with none included) stays neutral
 * rather than flashing red — there's nothing to be missing. Shared by the date
 * strip and the cycle header so the two cannot drift apart. */
export function staffingStatusClasses({
  percent,
  hasRequirement,
}: StaffingStatusClassesInput): StaffingStatusClasses {
  if (!hasRequirement) {
    return { text: 'text-muted-foreground', bar: 'bg-muted-foreground/30' };
  }
  if (percent >= 100) {
    return {
      text: 'text-green-700 dark:text-green-400',
      bar: 'bg-meter-success',
    };
  }
  if (percent >= 50) {
    return {
      text: 'text-yellow-700 dark:text-yellow-300',
      bar: 'bg-meter-warning',
    };
  }
  return { text: 'text-destructive', bar: 'bg-meter-danger' };
}
