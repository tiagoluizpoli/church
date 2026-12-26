import type { AppConfig } from '@church/app-config';
import {
  addCalendarDays,
  type CalendarDay,
  compareCalendarDays,
  now,
  today,
} from '@lunalabs/time';
import type { TimedJob } from '@lunalabs/timed-work';
import type { BillingNotificationRequestSchemas } from '../domain/billing-notification-kinds';
import type { IBillCharger } from '../domain/contracts/application/bill-charger';
import type { IBillMoneyNotices } from '../domain/contracts/application/bill-money-notices';
import type { LogError } from '../domain/contracts/application/charge-failure-line';
import type {
  CheckChargeInput,
  CheckPixAutomaticJobDependencies,
  CreateFailure,
  FallBackInput,
  NextAttemptInput,
  PaymentUrlInput,
  RefusedAttemptInput,
  ReplaceThenTellInput,
  TellAttemptFailedInput,
} from '../domain/contracts/application/check-pix-automatic-job';
import type { BillingAudienceRepository } from '../domain/contracts/infrastructure/billing-audience.repository';
import type { ChargeRepository } from '../domain/contracts/infrastructure/charge.repository';
import type { PixAutomaticRepository } from '../domain/contracts/infrastructure/pix-automatic.repository';
import { addBusinessDays } from '../domain/services/calendar/business-days';
import { chargeFailureLine } from './charge-failure-line';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** How many charges the job reads at a time; a run reads every batch. */
export const CHECK_PIX_AUTOMATIC_BATCH_SIZE = 20;

/** The payer's bank must have scheduled the payment by this many business days before the due day. */
const SCHEDULE_DEADLINE_BUSINESS_DAYS = 2;

/**
 * Follows each payable Pix Automático charge (spec #1551 section 8), hourly:
 * - Nothing scheduled by the second business day before the due day: the
 *   charge is cancelled, confirmed, the Bill gets an ordinary one, and the
 *   Owner and Finance are told Pix Automático can't be used this month.
 * - A refused attempt is told once ("payment attempt failed", #1791) and
 *   tried again on the first of `pixAutomaticRetryDays` after today. With no
 *   attempt left, the Bill gets an ordinary charge, whose page the notice
 *   carries.
 * - A charge whose authorization ended (its own replace failed) gets an
 *   ordinary one, untold: the end was told. A pending one's is left alone.
 * Once a cancel is confirmed the notice goes out even when the new charge
 * can't be created; that failure is thrown after. A failure never stops the
 * rest; the run then fails with the first.
 */
export class CheckPixAutomaticJob implements TimedJob {
  readonly name = 'billing.check-pix-automatic';
  readonly intervalMs: number;
  private readonly paymentProvider: CheckPixAutomaticJobDependencies['paymentProvider'];
  private readonly pixAutomaticRepository: Pick<
    PixAutomaticRepository,
    'listPayablePixAutomaticCharges' | 'recordFailedAttempts'
  >;
  private readonly chargeRepository: Pick<
    ChargeRepository,
    'findPayableCharge' | 'findChargeableBill' | 'lockBill'
  >;
  private readonly billingAudienceRepository: Pick<
    BillingAudienceRepository,
    'listBillingContacts'
  >;
  private readonly billCharger: Pick<
    IBillCharger,
    'replaceCharge' | 'cancelCharge' | 'chargeBill'
  >;
  private readonly moneyNotices: IBillMoneyNotices;
  private readonly notifications: IChurchNotifications<BillingNotificationRequestSchemas>;
  private readonly unitOfWork: UnitOfWork;
  private readonly retryDays: AppConfig['billing']['pixAutomaticRetryDays'];
  private readonly logError: LogError;

  constructor({
    paymentProvider,
    pixAutomaticRepository,
    chargeRepository,
    billingAudienceRepository,
    billCharger,
    moneyNotices,
    notifications,
    unitOfWork,
    policy,
    logError,
  }: CheckPixAutomaticJobDependencies) {
    this.paymentProvider = paymentProvider;
    this.pixAutomaticRepository = pixAutomaticRepository;
    this.chargeRepository = chargeRepository;
    this.billingAudienceRepository = billingAudienceRepository;
    this.billCharger = billCharger;
    this.moneyNotices = moneyNotices;
    this.notifications = notifications;
    this.unitOfWork = unitOfWork;
    this.intervalMs = policy.checkPixAutomaticIntervalMs;
    this.retryDays = policy.pixAutomaticRetryDays;
    this.logError = logError;
  }

  async run(): Promise<void> {
    const failures: unknown[] = [];
    const repository = this.pixAutomaticRepository;
    let after: string | undefined;
    do {
      const batch = await repository.listPayablePixAutomaticCharges({
        provider: this.paymentProvider.provider,
        limit: CHECK_PIX_AUTOMATIC_BATCH_SIZE,
        after,
      });
      for (const payable of batch) {
        try {
          await this.checkCharge({ payable });
        } catch (error) {
          const { churchId, charge } = payable;
          this.logError(
            chargeFailureLine({
              job: this.name,
              churchId,
              billId: charge.billId,
              chargeReference: charge.reference,
              error,
            }),
          );
          failures.push(error);
        }
      }
      after = batch.at(-1)?.charge.id;
    } while (after);
    if (failures.length > 0) throw failures[0];
  }

  private async checkCharge({ payable }: CheckChargeInput): Promise<void> {
    const { charge, dueOn, timeZone, authorizationState } = payable;
    if (authorizationState === 'pending') return;
    if (authorizationState !== 'active') {
      await this.billCharger.replaceCharge({ charge });
      return;
    }
    const day = today({ instant: now(), timeZone });
    const instruction = await this.paymentProvider.getInstruction({
      chargeId: charge.reference,
    });
    if (instruction?.status === 'refused') {
      await this.refusedAttempt({ payable, instruction, day });
      return;
    }
    if (instruction?.status === 'scheduled' || instruction?.status === 'done') {
      return;
    }
    // None scheduled yet (or its instruction was cancelled).
    const lastDay = addBusinessDays({
      day: dueOn,
      count: -SCHEDULE_DEADLINE_BUSINESS_DAYS,
    });
    if (compareCalendarDays({ left: day, right: lastDay }) < 0) return;
    await this.fallBack({ payable });
  }

  private async fallBack({ payable }: FallBackInput): Promise<void> {
    const { churchId, dueOn, charge } = payable;
    const { billId } = charge;
    await this.replaceThenTell({
      charge,
      tell: async () => {
        await this.unitOfWork.run(async (tx) => {
          // Paid or waived while the new charge was created: nothing to tell.
          const bill = await this.chargeRepository.lockBill({ billId, tx });
          if (bill?.status !== 'unpaid') return;
          const contacts =
            await this.billingAudienceRepository.listBillingContacts({
              churchId,
              tx,
            });
          await this.notifications.enqueue({
            tx,
            kind: 'pix_automatic_unavailable',
            to: contacts.map((userId) => ({ userId, churchId })),
            data: { dueOn },
          });
        });
      },
    });
  }

  /**
   * Cancels the charge, confirmed, and charges the Bill the ordinary way,
   * then tells, the new charge's create failing or not. Nothing is told when
   * the cancel found it paid or the Bill is no longer owed.
   */
  private async replaceThenTell({
    charge,
    tell,
  }: ReplaceThenTellInput): Promise<void> {
    const isCancelled = await this.billCharger.cancelCharge({ charge });
    if (!isCancelled) return;
    const bill = await this.chargeRepository.findChargeableBill({
      billId: charge.billId,
      minimumChargeCents: this.paymentProvider.minimumChargeCents(),
    });
    if (!bill) return;
    let failure: CreateFailure | null = null;
    try {
      await this.billCharger.chargeBill({ bill });
    } catch (error) {
      failure = { error };
    }
    await tell({ isReplaced: failure === null });
    if (failure) throw failure.error;
  }

  private async refusedAttempt({
    payable,
    instruction,
    day,
  }: RefusedAttemptInput): Promise<void> {
    const { charge, dueOn } = payable;
    const nextAttemptOn = this.nextAttemptOf({
      dueOn,
      attempt: instruction.attempt,
      day,
    });
    if (nextAttemptOn) {
      await this.tellAttemptFailed({
        payable,
        instruction,
        nextAttemptOn,
        paymentUrl: null,
      });
      // Asked again on the next run while the provider still has it refused.
      await this.paymentProvider.requestRetry({
        chargeId: charge.reference,
        day: nextAttemptOn,
      });
      return;
    }
    // No attempt left: the Bill is paid the ordinary way, whose page the
    // notice carries when it was created. A Bill paid meanwhile is told
    // nothing.
    await this.replaceThenTell({
      charge,
      tell: async ({ isReplaced }) => {
        await this.tellAttemptFailed({
          payable,
          instruction,
          nextAttemptOn: null,
          paymentUrl: isReplaced
            ? await this.paymentUrlOf({ billId: charge.billId })
            : null,
        });
      },
    });
  }

  /**
   * Each refused attempt is told once: the count moves under a condition.
   * The last notice counts past every retry, so it goes once even when an
   * earlier one covered the attempt it was refused on.
   */
  private async tellAttemptFailed({
    payable,
    instruction,
    nextAttemptOn,
    paymentUrl,
  }: TellAttemptFailedInput): Promise<void> {
    const { charge, failedAttempts } = payable;
    const failed =
      nextAttemptOn === null
        ? this.retryDays.length + 1
        : instruction.attempt + 1;
    if (failedAttempts >= failed) return;
    await this.unitOfWork.run(async (tx) => {
      const isRecorded = await this.pixAutomaticRepository.recordFailedAttempts(
        { chargeId: charge.id, from: failedAttempts, to: failed, tx },
      );
      if (!isRecorded) return;
      await this.moneyNotices.tellPaymentAttemptFailed({
        billId: charge.billId,
        attemptedOn: instruction.settlesOn,
        nextAttemptOn,
        paymentUrl,
        tx,
      });
    });
  }

  /** The first retry day after today still left to the refused attempt; null with none. */
  private nextAttemptOf({
    dueOn,
    attempt,
    day,
  }: NextAttemptInput): CalendarDay | null {
    for (const days of this.retryDays.slice(attempt)) {
      const candidate = addCalendarDays({ day: dueOn, days });
      if (compareCalendarDays({ left: candidate, right: day }) > 0) {
        return candidate;
      }
    }
    return null;
  }

  /**
   * The provider's page of the Bill's ordinary charge. Null when it can't
   * be read: the notice goes out without it rather than not at all.
   */
  private async paymentUrlOf({
    billId,
  }: PaymentUrlInput): Promise<string | null> {
    const payable = await this.chargeRepository.findPayableCharge({ billId });
    if (!payable) return null;
    try {
      const instructions = await this.paymentProvider.getPaymentInstructions({
        chargeId: payable.reference,
      });
      return instructions.cardPageUrl;
    } catch {
      return null;
    }
  }
}
