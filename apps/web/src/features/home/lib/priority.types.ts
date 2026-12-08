export interface PriorityCheck {
  id: string;
  ministryName: string;
  cycleName: string;
  answerBy?: string | null;
}

export interface PriorityFocus {
  cycleId: string;
  name: string;
  ministries: {
    ministryId: string;
    name: string;
    needed: number;
    filled: number;
  }[];
}

export type Priority =
  | { kind: 'check-overdue'; check: PriorityCheck }
  | { kind: 'setup' }
  | {
      kind: 'coverage-gap';
      ministryId: string;
      ministryName: string;
      cycleId: string;
      cycleName: string;
      open: number;
      filled: number;
      needed: number;
    }
  | {
      kind: 'unanswered';
      cycleName: string;
      count: number;
      asked: number;
      answered: number;
    }
  | { kind: 'check-pending'; check: PriorityCheck }
  | { kind: 'people-without-ministry'; count: number }
  | { kind: 'calm' };

/** Each source is absent when the caller does not hold it or it has not loaded. */
export interface PriorityInput {
  /** The Church's today, `YYYY-MM-DD`. */
  churchDay: string;
  /** The caller's unanswered availability checks, in server order. */
  checks?: PriorityCheck[];
  setupDone?: boolean;
  focus?: PriorityFocus | null;
  focusAvailability?: { asked: number; answered: number };
  withoutMinistry?: number;
}

/** The part of Home an Priority belongs to: the caller's own serving, leading schedules, or running the Church. */
export type HomeRole = 'serving' | 'scheduling' | 'church';
