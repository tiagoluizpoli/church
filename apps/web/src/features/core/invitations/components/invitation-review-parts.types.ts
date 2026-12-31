import type { ReactNode } from 'react';

export type ChurchAccessLevel = 'member' | 'admin';

export interface AlertProps {
  children: ReactNode;
}

export interface StatusFailedNoticeProps {
  error: unknown;
  isRetrying: boolean;
  onRetry: () => void;
}

export interface WrongLoginNoticeProps {
  maskedEmail: string;
  onLogOut: () => void;
  /** Shows the shield icon above the title. */
  withIcon?: boolean;
}

export interface AlreadyAcceptedNoticeProps {
  isPending: boolean;
  onContinue: () => void;
}

export interface InvitationFactProps {
  label: string;
  value: ReactNode;
}

export interface DeclinedNoticeProps {
  churchName: string;
}

export interface RequestFailedAlertProps {
  error: unknown;
}
