import type { BillingNotificationRequestSchemas } from '../domain/billing-notification-kinds';
import type {
  AnnouncePriceInput,
  AnnounceTermsInput,
  AnnounceTermsOutcome,
  BillingAnnouncementsDependencies,
  IBillingAnnouncements,
  TellPriceInput,
} from '../domain/contracts/application/billing-announcements';
import type { BillingAudienceRepository } from '../domain/contracts/infrastructure/billing-audience.repository';
import type { PriceTableRepository } from '../domain/contracts/infrastructure/price-table.repository';
import type { TermsRepository } from '../domain/contracts/infrastructure/terms.repository';
import { firstBillFrom } from '../domain/services/bill/first-bill';
import { memberRangeOf } from '../domain/services/pricing/member-range';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { IModuleSwitchBilling } from '@/modules/core/domain/contracts/application/module-switch-billing';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/**
 * The Platform Operator's price and Terms commands (spec #1550, sections 7
 * and 8): each writes its platform row and queues its Notifications in one
 * transaction, so neither happens without the other.
 */
export class BillingAnnouncements implements IBillingAnnouncements {
  private readonly priceTableRepository: PriceTableRepository;
  private readonly termsRepository: TermsRepository;
  private readonly billingAudienceRepository: BillingAudienceRepository;
  private readonly listPrices: Pick<IModuleSwitchBilling, 'findListPrices'>;
  private readonly notifications: IChurchNotifications<BillingNotificationRequestSchemas>;
  private readonly unitOfWork: UnitOfWork;

  constructor({
    priceTableRepository,
    termsRepository,
    billingAudienceRepository,
    listPrices,
    notifications,
    unitOfWork,
  }: BillingAnnouncementsDependencies) {
    this.priceTableRepository = priceTableRepository;
    this.termsRepository = termsRepository;
    this.billingAudienceRepository = billingAudienceRepository;
    this.listPrices = listPrices;
    this.notifications = notifications;
    this.unitOfWork = unitOfWork;
  }

  announcePrice(price: AnnouncePriceInput): Promise<number> {
    return this.unitOfWork.run(async (tx) => {
      const churches = await this.billingAudienceRepository.listChurches({
        modules: [price.module],
        tx,
      });
      let told = 0;
      for (const church of churches) {
        if (await this.tellPrice({ ...price, church, tx })) told += 1;
      }
      await this.priceTableRepository.savePrice({ ...price, tx });
      return told;
    });
  }

  /** Only a Church whose Member Range the price is for: true when it was told. */
  private async tellPrice({
    church: { churchId, timeZone },
    module,
    memberRange,
    priceReais,
    effectiveFrom,
    announcedAt,
    tx,
  }: TellPriceInput): Promise<boolean> {
    const {
      memberCount,
      modules: [current],
    } = await this.listPrices.findListPrices({
      churchId,
      modules: [module],
      at: announcedAt,
      tx,
    });
    const range = memberRangeOf({ count: memberCount });
    if (range.position !== memberRange) return false;
    const contacts = await this.billingAudienceRepository.listBillingContacts({
      churchId,
      tx,
    });
    await this.notifications.enqueue({
      tx,
      kind: 'price_change',
      to: contacts.map((userId) => ({ userId, churchId })),
      data: {
        module,
        memberRange: { from: range.from, upTo: range.upTo },
        priceReais,
        previousPriceReais: current?.priceReais ?? null,
        firstBillOn: firstBillFrom({ effectiveFrom, timeZone }),
      },
    });
    return true;
  }

  announceTerms({
    version,
    effectiveFrom,
    announcedAt,
  }: AnnounceTermsInput): Promise<AnnounceTermsOutcome> {
    return this.unitOfWork.run(async (tx) => {
      const isSaved = await this.termsRepository.saveVersion({
        version,
        announcedAt,
        effectiveFrom,
        tx,
      });
      if (!isSaved) return { kind: 'version-taken' };
      const audience = this.billingAudienceRepository;
      const churches = await audience.listChurches({ tx });
      for (const { churchId, timeZone } of churches) {
        const owners = await audience.listOwners({ churchId, tx });
        await this.notifications.enqueue({
          tx,
          kind: 'terms_version',
          to: owners.map((userId) => ({ userId, churchId })),
          data: {
            version,
            effectiveFrom,
            churchTimezone: timeZone,
            moment: 'announced',
          },
        });
      }
      return { kind: 'announced', churches: churches.length };
    });
  }
}
