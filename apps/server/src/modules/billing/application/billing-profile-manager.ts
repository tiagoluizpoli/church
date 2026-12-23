import { now } from '@lunalabs/time';
import type { BillingProfileRead } from '../domain/billing-profile';
import type {
  BillingProfileManagerDependencies,
  GetBillingProfileInput,
  IBillingProfileManager,
  SaveBillingProfileOutcome,
  SaveBillingProfileRequest,
} from '../domain/contracts/application/billing-profile-manager';
import type { BillingProfileRepository } from '../domain/contracts/infrastructure/billing-profile.repository';
import {
  isValidBillingDocument,
  normaliseBillingDocument,
} from '../domain/services/profile/billing-document';
import type { ChurchLegalDetailsRepository } from '@/modules/core/domain/contracts/infrastructure/church-legal-details.repository';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/**
 * The Billing Profile (spec #1551, section 2). Until one is saved, the read
 * answers a prefill from Core's Church Legal Profile and Main Address. Only a
 * save writes it; what a save does to unpaid Bills is ticket #1787's.
 */
export class BillingProfileManager implements IBillingProfileManager {
  private readonly billingProfileRepository: BillingProfileRepository;
  private readonly churchLegalDetailsRepository: ChurchLegalDetailsRepository;
  private readonly unitOfWork: UnitOfWork;

  constructor({
    billingProfileRepository,
    churchLegalDetailsRepository,
    unitOfWork,
  }: BillingProfileManagerDependencies) {
    this.billingProfileRepository = billingProfileRepository;
    this.churchLegalDetailsRepository = churchLegalDetailsRepository;
    this.unitOfWork = unitOfWork;
  }

  async get({ churchId }: GetBillingProfileInput): Promise<BillingProfileRead> {
    const saved = await this.billingProfileRepository.find({ churchId });
    if (saved) return { saved: true, ...saved };
    const { legalName, cnpj, mainAddress } =
      await this.churchLegalDetailsRepository.find({ churchId });
    return {
      saved: false,
      prefill: {
        legalName,
        documentType: cnpj === null ? null : 'cnpj',
        document: cnpj,
        email: null,
        address: mainAddress,
      },
    };
  }

  async save({
    churchId,
    actorId,
    profile,
  }: SaveBillingProfileRequest): Promise<SaveBillingProfileOutcome> {
    const document = normaliseBillingDocument({ value: profile.document });
    const { documentType: type } = profile;
    if (!isValidBillingDocument({ type, document })) {
      return { kind: 'document-invalid' };
    }
    const stored = { ...profile, document };
    const at = now();
    await this.unitOfWork.run(async (tx) => {
      await this.billingProfileRepository.save({
        churchId,
        profile: stored,
        actorId,
        correlationId: crypto.randomUUID(),
        at,
        tx,
      });
    });
    return {
      kind: 'saved',
      read: { saved: true, savedAt: at, profile: stored },
    };
  }
}
