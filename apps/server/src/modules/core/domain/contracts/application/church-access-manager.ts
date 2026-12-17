import type { ChurchAccessLevel } from '../../authority/types';
import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type { IAuthorityManager } from '@/modules/core/domain/contracts/application/authority-manager';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface ChangeChurchAccessRequest {
  /** Both from the authenticated Active Church context, never the payload. */
  churchId: ChurchId;
  actorId: UserId;
  /** Church Membership id. */
  memberId: string;
  accessLevel: ChurchAccessLevel;
}

export type ChangeChurchAccessOutcome =
  | { kind: 'forbidden' }
  | { kind: 'not-found' }
  | { kind: 'church-owner' }
  | { kind: 'last-admin' }
  | {
      kind: 'applied';
      memberId: string;
      accessLevel: ChurchAccessLevel;
      changed: boolean;
    };

export interface IChurchAccessManager {
  /** Sets a Church Member's Church access; the Owner's is fixed, and one ChurchAdmin always stays. */
  changeChurchAccess(
    input: ChangeChurchAccessRequest,
  ): Promise<ChangeChurchAccessOutcome>;
}

export interface DbChurchAccessManagerDependencies {
  authorityManager: IAuthorityManager;
  churchAccessRepository: ChurchAccessRepository;
  unitOfWork: UnitOfWork;
}
