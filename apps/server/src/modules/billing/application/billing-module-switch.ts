import { type Instant, now } from '@lunalabs/time';
import {
  type BillingNotificationRequestSchemas,
  RETENTION_WARNING_KINDS,
} from '../domain/billing-notification-kinds';
import type { IBillIssuer } from '../domain/contracts/application/bill-issuer';
import type {
  BillingModuleSwitchDependencies,
  FindMemberRangeCountInput,
  SwitchAudience,
  SwitchAudienceOfInput,
} from '../domain/contracts/application/billing-module-switch';
import type { IBillingStanding } from '../domain/contracts/application/billing-standing';
import type { BillingAudienceRepository } from '../domain/contracts/infrastructure/billing-audience.repository';
import type { CourtesyRepository } from '../domain/contracts/infrastructure/courtesy.repository';
import type { MemberCountRepository } from '../domain/contracts/infrastructure/member-count.repository';
import type { ModuleTrialRepository } from '../domain/contracts/infrastructure/module-trial.repository';
import type { PriceTableRepository } from '../domain/contracts/infrastructure/price-table.repository';
import type { TermsRepository } from '../domain/contracts/infrastructure/terms.repository';
import type { BillingPermissionQuestion } from '../domain/permissions/billing-access';
import {
  courtesyInForceAt,
  trialUsedByCourtesy,
} from '../domain/services/courtesy/courtesy';
import { memberCountMonthOf } from '../domain/services/pricing/member-count-month';
import { memberRangeOf } from '../domain/services/pricing/member-range';
import { earliestTurnOffOf } from '../domain/services/trial/earliest-turn-off';
import {
  chargeableFromOnTurnOn,
  trialDaysOf,
} from '../domain/services/trial/trial-days';
import type { IAuthorityManager } from '@/modules/core/domain/contracts/application/authority-manager';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type {
  AcceptTermsInput,
  BeforeModulesChangeAnswer,
  BeforeModulesChangeInput,
  ChurchTermsView,
  FindListPricesInput,
  FindTermsInput,
  FindTrialsInput,
  IModuleSwitchBilling,
  IsTurnOnBlockedInput,
  ListPrices,
  MaySeeBillingInput,
  MayTurnOnAnswer,
  MayTurnOnInput,
  ModuleSwitchBillingInput,
  ModuleTrialView,
  QueueRetentionWarningInput,
  TurnOffAppliedInput,
} from '@/modules/core/domain/contracts/application/module-switch-billing';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';

/**
 * Billing's answers to the Module switch. A paid Module turns on only with no
 * Bill overdue, the Terms in effect accepted and a price in effect for the
 * Church's Member Range: it fails closed. Its first turn-on starts its Trial.
 */
export class BillingModuleSwitch implements IModuleSwitchBilling {
  private readonly authorityManager: IAuthorityManager<BillingPermissionQuestion>;
  private readonly churchRepository: ChurchRepository;
  private readonly memberCountRepository: MemberCountRepository;
  private readonly moduleTrialRepository: ModuleTrialRepository;
  private readonly courtesyRepository: Pick<CourtesyRepository, 'findFacts'>;
  private readonly priceTableRepository: PriceTableRepository;
  private readonly termsRepository: TermsRepository;
  private readonly billingAudienceRepository: BillingAudienceRepository;
  private readonly notifications: IChurchNotifications<BillingNotificationRequestSchemas>;
  private readonly billIssuer: IBillIssuer;
  private readonly billingStanding: IBillingStanding;
  private readonly churchModuleRepository: BillingModuleSwitchDependencies['churchModuleRepository'];
  private readonly trialDays: number;

  constructor({
    authorityManager,
    churchRepository,
    memberCountRepository,
    moduleTrialRepository,
    courtesyRepository,
    priceTableRepository,
    termsRepository,
    billingAudienceRepository,
    notifications,
    billIssuer,
    billingStanding,
    churchModuleRepository,
    config,
  }: BillingModuleSwitchDependencies) {
    this.authorityManager = authorityManager;
    this.churchRepository = churchRepository;
    this.memberCountRepository = memberCountRepository;
    this.moduleTrialRepository = moduleTrialRepository;
    this.courtesyRepository = courtesyRepository;
    this.priceTableRepository = priceTableRepository;
    this.termsRepository = termsRepository;
    this.billingAudienceRepository = billingAudienceRepository;
    this.notifications = notifications;
    this.billIssuer = billIssuer;
    this.billingStanding = billingStanding;
    this.churchModuleRepository = churchModuleRepository;
    this.trialDays = config.billing.trialDays;
  }

  /**
   * Issues the month's missing Bill first, so no change after midnight alters
   * it, and names the Modules it left out as locked. A missing price refuses
   * the change; it was reported.
   */
  async beforeModulesChange({
    churchId,
    at,
    tx,
  }: BeforeModulesChangeInput): Promise<BeforeModulesChangeAnswer> {
    const outcome = await this.billIssuer.issueMissing({ churchId, at, tx });
    if (outcome.kind === 'price-missing') {
      return { ready: false, reason: 'BILL_PRICE_MISSING' };
    }
    // The 1st's Bill left out the locked Modules: Core turns them off (spec #1552, section 8).
    if (outcome.kind === 'issued') {
      return { ready: true, turnOffAutomatically: outcome.lockedModules };
    }
    return { ready: true };
  }

  async findListPrices({
    churchId,
    modules,
    at,
    tx,
  }: FindListPricesInput): Promise<ListPrices> {
    const memberCount = await this.findMemberRangeCount({ churchId, at, tx });
    const { position, from, upTo } = memberRangeOf({ count: memberCount });
    const prices = [];
    for (const module of modules) {
      const priceReais = await this.priceTableRepository.findPriceInEffect({
        module,
        memberRange: position,
        at,
        tx,
      });
      prices.push({ module, priceReais });
    }
    return { memberCount, memberRange: { from, upTo }, modules: prices };
  }

  /**
   * This month's highest count in the Church's time zone, or a live count
   * before its first count: no month starts from last month's figure.
   */
  private async findMemberRangeCount({
    churchId,
    at,
    tx,
  }: FindMemberRangeCountInput): Promise<number> {
    const { timezone: timeZone } = await this.churchRepository.getById({
      id: churchId,
      tx,
    });
    const month = memberCountMonthOf({ at, timeZone });
    const repository = this.memberCountRepository;
    const highest = await repository.findHighest({ churchId, month, tx });
    return highest ?? (await repository.countLive({ churchId, tx }));
  }

  async findTerms({
    churchId,
    at,
    tx,
  }: FindTermsInput): Promise<ChurchTermsView | null> {
    const repository = this.termsRepository;
    const version = await repository.findVersionInEffect({ at, tx });
    if (version === null) return null;
    const isAccepted = await repository.isAccepted({ churchId, version, tx });
    const announced = await repository.findAnnounced({ at, tx });
    return { version, isAccepted, announced };
  }

  /**
   * Asked under the Church lock, so the Terms, the count and the price can't
   * change before the turn-on.
   */
  async mayTurnOn({
    churchId,
    module,
    at,
    acceptedTermsVersion,
    tx,
  }: MayTurnOnInput): Promise<MayTurnOnAnswer> {
    if (await this.isTurnOnBlocked({ churchId, at, tx })) {
      return { allowed: false, reason: 'BILL_OVERDUE' };
    }
    const terms = await this.findTerms({ churchId, at, tx });
    const isAccepting = acceptedTermsVersion === terms?.version;
    if (!terms || !(terms.isAccepted || isAccepting)) {
      return { allowed: false, reason: 'TERMS_NOT_ACCEPTED' };
    }
    const {
      modules: [price],
    } = await this.findListPrices({ churchId, modules: [module], at, tx });
    if (price?.priceReais == null) {
      return { allowed: false, reason: 'MODULE_PRICE_MISSING' };
    }
    return { allowed: true };
  }

  /** The one overdue rule, asked through Billing's standing (#1305, #1552). */
  isTurnOnBlocked({
    churchId,
    at,
    tx,
  }: IsTurnOnBlockedInput): Promise<boolean> {
    return this.billingStanding.hasOverdueBill({ churchId, at, tx });
  }

  async acceptTerms({
    version,
    ...acceptance
  }: AcceptTermsInput): Promise<void> {
    const { at, tx } = acceptance;
    const inEffect = await this.termsRepository.findVersionInEffect({ at, tx });
    if (version !== inEffect) return;
    await this.termsRepository.saveAcceptance({ version, ...acceptance });
  }

  /** At once during the Trial; at the month's end once the Module costs money. */
  async findEarliestTurnOff({
    churchId,
    module,
    at,
    tx,
  }: ModuleSwitchBillingInput): Promise<Instant> {
    const trials = await this.moduleTrialRepository.list({ churchId, tx });
    const trial = trials.find((row) => row.module === module);
    // A Module never turned on has no Trial and costs nothing.
    if (!trial) return at;
    const { timezone: timeZone } = await this.churchRepository.getById({
      id: churchId,
      tx,
    });
    const { chargeableFrom } = trial;
    return earliestTurnOffOf({ chargeableFrom, at, timeZone });
  }

  async findTrials({
    churchId,
    modules,
    tx,
  }: FindTrialsInput): Promise<ModuleTrialView[]> {
    const { timeZone, periods, trials } =
      await this.courtesyRepository.findFacts({ churchId, tx });
    // A Courtesy reads to Core as a neutral "free until" (spec #1554, section 8).
    const courtesy = courtesyInForceAt({ periods, at: now(), timeZone });
    const free = courtesy && { lastDay: courtesy.until };
    return modules.map((module) => {
      const trial = trials.find((row) => row.module === module);
      if (!trial) return { module, trial: null, chargeableFrom: null, free };
      const { startedAt, lastDay, chargeableFrom } = trial;
      return { module, trial: { startedAt, lastDay }, chargeableFrom, free };
    });
  }

  /**
   * Under the Church lock: a Module turned on again keeps its Trial, free to
   * its last day, and costs money from the turn-on's day once it is used.
   */
  async onTurnedOn({
    churchId,
    module,
    at,
    tx,
  }: ModuleSwitchBillingInput): Promise<void> {
    const repository = this.moduleTrialRepository;
    const { timeZone, periods, trials } =
      await this.courtesyRepository.findFacts({ churchId, tx });
    const trial = trials.find((row) => row.module === module);
    if (!trial) {
      const { trialDays } = this;
      // P2: first turned on during a Courtesy, the Trial is recorded as used.
      const days = courtesyInForceAt({ periods, at, timeZone })
        ? trialUsedByCourtesy({ at, timeZone })
        : trialDaysOf({ startedAt: at, timeZone, trialDays });
      await repository.startIfAbsent({
        churchId,
        module,
        startedAt: at,
        ...days,
        tx,
      });
      return;
    }
    const chargeableFrom = chargeableFromOnTurnOn({ trial, at, timeZone });
    if (chargeableFrom === trial.chargeableFrom) return;
    await repository.saveChargeableFrom({
      churchId,
      module,
      chargeableFrom,
      tx,
    });
  }

  /**
   * The turn-off bell (spec #1550, section 8): the Owner and Finance are told
   * the monthly price the Church no longer pays; every other Owner or Admin
   * who manages the Church is told it happened, without amounts. An automatic
   * one (spec #1552, section 8) says so, and emails the Owner and Finance too.
   */
  async onTurnOffApplied({
    churchId,
    module,
    kind,
    at,
    tx,
  }: TurnOffAppliedInput): Promise<void> {
    const {
      modules: [price],
    } = await this.findListPrices({ churchId, modules: [module], at, tx });
    const priceReais = price?.priceReais ?? null;
    const { billingContacts, managers, churchTimezone } = await this.audienceOf(
      { churchId, tx },
    );
    const notice = { module, appliedAt: at, churchTimezone };
    const reason = kind === 'automatic' ? { reason: kind } : {};
    await this.notifications.enqueue({
      tx,
      kind: 'module_turned_off',
      to: billingContacts.map((userId) => ({ userId, churchId })),
      data: { ...notice, ...reason, audience: 'billing', priceReais },
    });
    await this.notifications.enqueue({
      tx,
      kind: 'module_turned_off',
      to: managers.map((userId) => ({ userId, churchId })),
      data: { ...notice, ...reason, audience: 'manager' },
    });
    if (kind !== 'automatic') return;
    await this.notifications.enqueue({
      tx,
      kind: 'module_turned_off_automatically_email',
      to: billingContacts.map((userId) => ({ userId, churchId })),
      data: { ...notice, priceReais },
    });
  }

  /**
   * The Lock bells (spec #1552, section 11), once per Lock: the Owner and
   * Finance get a bell and an email; every other manager a bell with no money
   * words. A Module locked before this one already sent them.
   */
  async onLockApplied({
    churchId,
    module,
    at,
    tx,
  }: ModuleSwitchBillingInput): Promise<void> {
    const stored = await this.churchModuleRepository.list({ churchId, tx });
    const lockedBefore = stored.some(
      (state) => state.module !== module && state.lockedSince !== null,
    );
    if (lockedBefore) return;
    const { billingContacts, managers, churchTimezone } = await this.audienceOf(
      { churchId, tx },
    );
    const notice = { lockedAt: at, churchTimezone };
    await this.notifications.enqueue({
      tx,
      kind: 'billing_lock_applied',
      to: billingContacts.map((userId) => ({ userId, churchId })),
      data: { ...notice, audience: 'billing' },
    });
    await this.notifications.enqueue({
      tx,
      kind: 'billing_lock_applied_email',
      to: billingContacts.map((userId) => ({ userId, churchId })),
      data: notice,
    });
    await this.notifications.enqueue({
      tx,
      kind: 'billing_lock_applied',
      to: managers.map((userId) => ({ userId, churchId })),
      data: { ...notice, audience: 'manager' },
    });
  }

  /**
   * The overdue line is in the warning only while a Bill is overdue: turning
   * the Module on again needs it paid first.
   */
  async queueRetentionWarning({
    churchId,
    module,
    warning,
    offSince,
    deletionOn,
    at,
    tx,
  }: QueueRetentionWarningInput): Promise<void> {
    const billingContacts =
      await this.billingAudienceRepository.listBillingContacts({
        churchId,
        tx,
      });
    const hasOverdueBill = await this.billingStanding.hasOverdueBill({
      churchId,
      at,
      tx,
    });
    await this.notifications.enqueue({
      tx,
      kind: RETENTION_WARNING_KINDS[warning],
      to: billingContacts.map((userId) => ({ userId, churchId })),
      data: { module, offSince, queuedAt: at, deletionOn, hasOverdueBill },
    });
  }

  /** The Owner and Finance, then every other Owner or Admin, and the Church's time zone. */
  private async audienceOf({
    churchId,
    tx,
  }: SwitchAudienceOfInput): Promise<SwitchAudience> {
    const billingContacts =
      await this.billingAudienceRepository.listBillingContacts({
        churchId,
        tx,
      });
    const admins = await this.churchRepository.listAdminUserIds({
      id: churchId,
      tx,
    });
    const { timezone: churchTimezone } = await this.churchRepository.getById({
      id: churchId,
      tx,
    });
    return {
      billingContacts,
      managers: admins.filter((id) => !billingContacts.includes(id)),
      churchTimezone,
    };
  }

  /** Those who hold `billing:bills.view`: the Owner and Finance. */
  async maySeeBilling({
    churchId,
    actorId,
    tx,
  }: MaySeeBillingInput): Promise<boolean> {
    const decision = await this.authorityManager.decidePermission({
      churchId,
      userId: actorId,
      question: { permission: 'billing:bills.view', record: { churchId } },
      tx,
    });
    return decision.allowed;
  }
}
