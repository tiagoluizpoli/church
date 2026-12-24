import type {
  BillingProfile,
  BillingProfileRead,
} from '@/modules/billing/domain/billing-profile';
import type { IBillSettler } from '@/modules/billing/domain/contracts/application/bill-settler';
import type { BillRepository } from '@/modules/billing/domain/contracts/infrastructure/bill.repository';
import type { BillingProfileRepository } from '@/modules/billing/domain/contracts/infrastructure/billing-profile.repository';
import type { BillingPermissionQuestion } from '@/modules/billing/domain/permissions/billing-access';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { IAuthorityManager } from '@/modules/core/domain/contracts/application/authority-manager';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { ChurchLegalDetailsRepository } from '@/modules/core/domain/contracts/infrastructure/church-legal-details.repository';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface GetBillingProfileInput {
  churchId: ChurchId;
}

export interface SaveBillingProfileRequest {
  churchId: ChurchId;
  actorId: UserId;
  /** The document as typed: a mask and lowercase letters are accepted. */
  profile: BillingProfile;
}

export type SaveBillingProfileOutcome =
  | ({ kind: 'saved' } & BillingProfileAnswer)
  | { kind: 'document-invalid' }
  | { kind: 'forbidden' };

/** The Billing Profile as read, and whether a Courtesy hides its missing-profile alert. */
export interface BillingProfileAnswer {
  read: BillingProfileRead;
  /**
   * True only with no profile saved, while a Courtesy waits for its ending
   * notice: the "Adicione os dados de cobrança" alert waits with it (spec #1554).
   */
  courtesyHidesAlert: boolean;
}

/** The Billing Profile: read with its prefill, and saved on purpose. */
export interface IBillingProfileManager {
  get(input: GetBillingProfileInput): Promise<BillingProfileAnswer>;
  /** A wrong CPF or CNPJ saves nothing, nor an actor no longer allowed. */
  save(input: SaveBillingProfileRequest): Promise<SaveBillingProfileOutcome>;
}

export interface BillingProfileManagerDependencies {
  billingProfileRepository: BillingProfileRepository;
  churchLegalDetailsRepository: ChurchLegalDetailsRepository;
  /** A save makes the profile the payer of unpaid Bills that never had one. */
  billRepository: Pick<BillRepository, 'attachPayer'>;
  /** Saved under the Church lock, so no Bill is issued beside it without it. */
  churchAccessRepository: Pick<ChurchAccessRepository, 'lockChurch'>;
  /** The settle step, after the save changed the Bills' payer. */
  billSettler: IBillSettler;
  /** Decides billing:bills.change again under the Church lock. */
  authorityManager: Pick<
    IAuthorityManager<BillingPermissionQuestion>,
    'decidePermission'
  >;
  unitOfWork: UnitOfWork;
}
