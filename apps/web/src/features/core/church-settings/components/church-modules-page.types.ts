import type { ReactNode } from 'react';
import type { ModulesListProps } from '@/features/core/church-settings/components/church-modules-list.types';
import type { GetChurchModules200 } from '@/infrastructure/api/churchAPI.schemas';

/** The Church's member count and Member Range, as the Modules read gives them. */
export type ChurchRange = Pick<
  GetChurchModules200,
  'memberCount' | 'memberRange'
>;

export interface ChurchModulesPageProps
  extends Pick<
    ModulesListProps,
    'onChanges' | 'proRated' | 'setupProgress' | 'onModulesChanged'
  > {
  /** The next Bill beside the list; null for who may not see the Church's bills. */
  billPanel: ReactNode;
  /** Billing's alert under the header; null for who may not see the Church's bills. */
  billingAlert: ReactNode;
  /** The header's Member Range and member count. */
  renderRange: (range: ChurchRange) => ReactNode;
}
