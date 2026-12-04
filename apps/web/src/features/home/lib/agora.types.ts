export interface AgoraCheck {
  id: string;
  ministryName: string;
  cycleName: string;
  answerBy?: string | null;
}

export interface AgoraFocus {
  cycleId: string;
  name: string;
  ministries: {
    ministryId: string;
    name: string;
    needed: number;
    filled: number;
  }[];
}

export type Agora =
  | { kind: 'check-overdue'; check: AgoraCheck }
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
  | { kind: 'check-pending'; check: AgoraCheck }
  | { kind: 'people-without-ministry'; count: number }
  | { kind: 'calm' };

/** Each source is absent when the caller does not hold it or it has not loaded. */
export interface AgoraInput {
  /** The Church's today, `YYYY-MM-DD`. */
  churchDay: string;
  /** The caller's unanswered availability checks, in server order. */
  checks?: AgoraCheck[];
  setupDone?: boolean;
  focus?: AgoraFocus | null;
  focusAvailability?: { asked: number; answered: number };
  withoutMinistry?: number;
}
