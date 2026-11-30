import type { ScheduleScope } from '@/features/scheduling/components/availability-status-section.types';

export interface UseAnswersRemindInput extends ScheduleScope {
  /** The answers read's own cooldown end, an ISO instant. */
  remindAvailableAt?: string | null;
}

export interface AnswersRemind {
  /** Sends the reminder, unless one is cooling down. */
  remind: () => void;
  pending: boolean;
  coolingDown: boolean;
  /** The Church wall time the cooldown ends at, formatted; empty without one. */
  cooldownTime: string;
  /** Why the last reminder failed, for this Schedule; undefined after a success. */
  errorMessage?: string;
}
