import type { ReactNode } from 'react';
import type { ModulesListProps } from '@/features/core/church-settings/components/church-modules-list.types';

export interface ChurchModulesPageProps
  extends Pick<
    ModulesListProps,
    | 'seesBills'
    | 'bills'
    | 'asked'
    | 'onAsked'
    | 'payment'
    | 'setupProgress'
    | 'onModulesChanged'
  > {
  /** Billing's alerts under the header. */
  billingAlert: ReactNode;
  /** False until Billing's alerts are known: the page waits, so nothing jumps when one comes. */
  isAlertKnown: boolean;
}
