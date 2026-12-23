import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';

/** The server's logger: one line, no object. */
export type LogError = (message: string) => void;

export interface ChargeFailureLineInput {
  /** The Timed work job, such as `billing.create-charges`. */
  job: string;
  /** Omitted where the job reads only the charge; the Bill names its Church. */
  churchId?: ChurchId;
  billId: string;
  /** The provider's id for the charge, when there is one. */
  chargeReference?: string;
  error: unknown;
}
