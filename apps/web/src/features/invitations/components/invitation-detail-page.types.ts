import type { ReactNode } from 'react';
import type { GetInvitation200 } from '@/infrastructure/api/churchAPI.schemas';

export interface InvitationDetailPageProps {
  /** Unvalidated route segment; anything but `church` or `ministry` is not found. */
  kind: string;
  id: string;
}

export interface InvitationDetailProps {
  invitation: GetInvitation200;
}

export interface InvitationFactInput extends InvitationDetailProps {
  timeZone: string;
}

export interface Fact {
  key: string;
  label: string;
  value: ReactNode;
}
