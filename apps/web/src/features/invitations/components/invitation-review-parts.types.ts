import type { ReactNode } from 'react';

export type ChurchAccessLevel = 'member' | 'admin';

export interface AlertProps {
  children: ReactNode;
}

export interface UnavailableNoticeProps {
  /** The way out the caller offers, such as Voltar on a signed-in page. */
  action: ReactNode;
}

export interface ThrottledNoticeProps {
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
  value: string;
}
