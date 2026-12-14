import type {
  Priority,
  PriorityCheck,
  PriorityFocus,
  PriorityInput,
} from './priority.types';
import type { HomeRole } from '@/shared/components/home-widget-registry.types';

const answerDay = (check: PriorityCheck) => check.answerBy?.slice(0, 10);

/**
 * The one thing Home asks for first, by a fixed priority: an overdue answer
 * of the caller's own, unfinished setup, the focus Cycle's biggest staffing
 * gap, its unanswered availability, the caller's next answer, then people
 * without a Ministry. `calm` when nothing waits.
 */
export function derivePriority({
  churchDay,
  checks = [],
  setupDone,
  focus,
  focusAvailability,
  withoutMinistry,
}: PriorityInput): Priority {
  // Undated checks sort last; equal days keep server order.
  const byDeadline = checks
    .map((check, index) => ({ check, day: answerDay(check) ?? '9999', index }))
    .toSorted((a, b) => a.day.localeCompare(b.day) || a.index - b.index);
  const overdue = byDeadline.find(({ day }) => day < churchDay);
  if (overdue) return { kind: 'check-overdue', check: overdue.check };
  if (setupDone === false) return { kind: 'setup' };
  const gap = focus?.ministries.reduce<
    PriorityFocus['ministries'][number] | null
  >(
    (worst, ministry) =>
      ministry.needed - ministry.filled >
      (worst ? worst.needed - worst.filled : 0)
        ? ministry
        : worst,
    null,
  );
  if (focus && gap)
    return {
      kind: 'coverage-gap',
      ministryId: gap.ministryId,
      ministryName: gap.name,
      cycleId: focus.cycleId,
      cycleName: focus.name,
      open: gap.needed - gap.filled,
      filled: gap.filled,
      needed: gap.needed,
    };
  const unanswered = focusAvailability
    ? focusAvailability.asked - focusAvailability.answered
    : 0;
  if (focus && focusAvailability && unanswered > 0)
    return {
      kind: 'unanswered',
      cycleName: focus.name,
      count: unanswered,
      asked: focusAvailability.asked,
      answered: focusAvailability.answered,
    };
  if (byDeadline[0])
    return { kind: 'check-pending', check: byDeadline[0].check };
  if (withoutMinistry)
    return { kind: 'people-without-ministry', count: withoutMinistry };
  return { kind: 'calm' };
}

const ROLE_OF: Record<Priority['kind'], HomeRole | null> = {
  'check-overdue': 'serving',
  'check-pending': 'serving',
  'coverage-gap': 'scheduling',
  unanswered: 'scheduling',
  setup: 'church',
  'people-without-ministry': 'church',
  calm: null,
};

/** Which Home section shows the Priority, so an admin who serves can tell their own answer from the Church's work. `null` when calm. */
export const priorityRole = (priority: Priority): HomeRole | null =>
  ROLE_OF[priority.kind];
