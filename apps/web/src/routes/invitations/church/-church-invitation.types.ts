import type { ReactNode } from 'react';
import type { z } from 'zod';
import type {
  PreviewChurchInvitation200,
  RedeemChurchInvitation200,
} from '@/infrastructure/api/churchAPI.schemas';
import type { churchOnlyWarningSearchSchema } from '@/shared/utils/church-only-warning';

export type ChurchOnlyWarningSearch = z.infer<
  typeof churchOnlyWarningSearchSchema
>;

export interface RemainingCooldownSecondsInput {
  codeSentAt: number | null;
  now: number;
}

export interface StatusOfInput {
  error: unknown;
}

export interface RedemptionFailureDescription {
  title: string;
  description: string;
  canRetry: boolean;
  clearCode: boolean;
  /** The email has a login: the signed-in review is the way on. */
  offersSignedInReview?: boolean;
}

/** Redeem outcomes that move on rather than being described. */
interface JoinedKinds {
  kind: 'full-success' | 'church-only';
}

export interface DescribeRedemptionOutcomeInput {
  outcome: Exclude<RedeemChurchInvitation200, JoinedKinds>;
  /** A paired offer can be reviewed and accepted signed in. */
  paired: boolean;
}

export interface SignedInReviewLinkProps {
  churchInvitationId: string;
  /** Set for a paired offer, which is reviewed through its Ministry half. */
  ministryInvitationId: string | undefined;
}

export interface InvitationSummaryProps {
  preview: PreviewChurchInvitation200;
}

export interface FieldError {
  message?: string;
}

export interface FieldErrorsProps {
  errors: ReadonlyArray<FieldError | undefined>;
}

export interface NoticeProps {
  title: string;
  description?: string;
  children?: ReactNode;
}
