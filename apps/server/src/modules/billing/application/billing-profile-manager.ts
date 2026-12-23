import { now } from '@lunalabs/time';
import type { BillingProfileRead } from '../domain/billing-profile';
import type {
  BillingProfileAnswer,
  BillingProfileManagerDependencies,
  GetBillingProfileInput,
  IBillingProfileManager,
  SaveBillingProfileOutcome,
  SaveBillingProfileRequest,
} from '../domain/contracts/application/billing-profile-manager';
import type { BillRepository } from '../domain/contracts/infrastructure/bill.repository';
import type { BillingProfileRepository } from '../domain/contracts/infrastructure/billing-profile.repository';
import type { BillingPermissionQuestion } from '../domain/permissions/billing-access';
import { waitsForEndingNotice } from '../domain/services/courtesy/courtesy';
import {
  isValidBillingDocument,
  normaliseBillingDocument,
} from '../domain/services/profile/billing-document';
import type { IAuthorityManager } from '@/modules/core/domain/contracts/application/authority-manager';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { ChurchLegalDetailsRepository } from '@/modules/core/domain/contracts/infrastructure/church-legal-details.repository';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/**
 * The Billing Profile (spec #1551, section 2). Until one is saved, the read
 * answers a prefill from Core's Church Legal Profile and Main Address. Only a
 * save writes it. A save also makes it the payer of every unpaid Bill that
 * never had one (Q3, decided by the owner on 2026-12-22); a Bill that had a
 * payer keeps it, and no due day moves. Who may save it is decided again under
 * the Church lock, as access changes take it: a revocation committed while
 * the save waited wins.
 */
export class BillingProfileManager implements IBillingProfileManager {
  private readonly billingProfileRepository: BillingProfileRepository;
  private readonly churchLegalDetailsRepository: ChurchLegalDetailsRepository;
  private readonly billRepository: Pick<BillRepository, 'attachPayer'>;
  private readonly churchAccessRepository: Pick<
    ChurchAccessRepository,
    'lockChurch'
  >;
  private readonly billSettler: BillingProfileManagerDependencies['billSettler'];
  private readonly authorityManager: Pick<
    IAuthorityManager<BillingPermissionQuestion>,
    'decidePermission'
  >;
  private readonly unitOfWork: UnitOfWork;

  constructor({
    billingProfileRepository,
    churchLegalDetailsRepository,
    billRepository,
    churchAccessRepository,
    billSettler,
    authorityManager,
    unitOfWork,
  }: BillingProfileManagerDependencies) {
    this.billingProfileRepository = billingProfileRepository;
    this.churchLegalDetailsRepository = churchLegalDetailsRepository;
    this.billRepository = billRepository;
    this.churchAccessRepository = churchAccessRepository;
    this.billSettler = billSettler;
    this.authorityManager = authorityManager;
    this.unitOfWork = unitOfWork;
  }

  async get({
    churchId,
  }: GetBillingProfileInput): Promise<BillingProfileAnswer> {
    const { saved, timeZone, courtesyPeriods } =
      await this.billingProfileRepository.findWithCourtesy({ churchId });
    if (saved) {
      return { read: { saved: true, ...saved }, courtesyHidesAlert: false };
    }
    const { legalName, cnpj, mainAddress } =
      await this.churchLegalDetailsRepository.find({ churchId });
    const courtesyHidesAlert = waitsForEndingNotice({
      periods: courtesyPeriods,
      at: now(),
      timeZone,
    });
    const read: BillingProfileRead = {
      saved: false,
      prefill: {
        legalName,
        documentType: cnpj === null ? null : 'cnpj',
        document: cnpj,
        email: null,
        address: mainAddress,
      },
    };
    return { read, courtesyHidesAlert };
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
    return this.unitOfWork.run<SaveBillingProfileOutcome>(async (tx) => {
      await this.churchAccessRepository.lockChurch({ churchId, tx });
      const { allowed } = await this.authorityManager.decidePermission({
        churchId,
        userId: actorId,
        question: { permission: 'billing:bills.change', record: { churchId } },
        tx,
      });
      if (!allowed) return { kind: 'forbidden' };
      // Read under the Church's lock: a save waiting past midnight attaches the payer then.
      const at = now();
      await this.billingProfileRepository.save({
        churchId,
        profile: stored,
        actorId,
        correlationId: crypto.randomUUID(),
        at,
        tx,
      });
      await this.billRepository.attachPayer({
        churchId,
        payer: stored,
        at,
        tx,
      });
      // Asked after every change to the Church's Bills: does nothing while one is overdue.
      await this.billSettler.settle({ churchId, tx });
      return {
        kind: 'saved',
        read: { saved: true, savedAt: at, profile: stored },
        // A saved profile has no alert to hide.
        courtesyHidesAlert: false,
      };
    });
  }
}
