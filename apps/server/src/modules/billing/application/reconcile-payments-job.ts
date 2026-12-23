import { addCalendarDays, addMinutes, now, today } from '@lunalabs/time';
import type { TimedJob } from '@lunalabs/timed-work';
import type { IBillCharger } from '../domain/contracts/application/bill-charger';
import type { LogError } from '../domain/contracts/application/charge-failure-line';
import type { IPaymentApplier } from '../domain/contracts/application/payment-applier';
import type { IPixAutomaticManager } from '../domain/contracts/application/pix-automatic-manager';
import type {
  ReconcilePaymentsJobDependencies,
  ReconcileStepInput,
} from '../domain/contracts/application/reconcile-payments-job';
import type { ChargeRepository } from '../domain/contracts/infrastructure/charge.repository';
import type {
  ChangedChargesCursor,
  PaymentProvider,
  ProviderChargeStatus,
} from '../domain/contracts/infrastructure/payment-provider';
import type { PixAutomaticRepository } from '../domain/contracts/infrastructure/pix-automatic.repository';
import { chargeFailureLine } from './charge-failure-line';

/** How many rows the job reads at a time; a run reads every batch. */
export const RECONCILE_BATCH_SIZE = 20;

/** The provider's largest page of charges (Asaas's 100). */
export const RECONCILE_PAGE_SIZE = 100;

const MINUTES_PER_DAY = 24 * 60;

/** The provider's calendar, for "the last 180 days". */
const PROVIDER_TIME_ZONE = 'America/Sao_Paulo';

/** A paid charge isn't final: these take money back. */
const REVERSED: ProviderChargeStatus[] = [
  'refunded',
  'chargeback-requested',
  'chargeback-lost',
];

/**
 * Catches what a lost webhook missed (spec #1551 section 7), daily: Asaas
 * deletes undelivered events after 14 days, and "paid" isn't final.
 * - It reads again every payable charge, whatever its Bill's status, and
 *   cancels one still payable on a Bill nobody owes (paid through an older
 *   charge, forgiven, or of a deleted Church).
 * - It finds a charge our side lost by the Bill's reference: the provider's
 *   create answers a Bill's live charge, so a chargeable Bill with no
 *   payable charge is charged through the same step as
 *   `billing.create-charges`.
 * - It lists the charges refunded or charged back over the last
 *   `reconcileReversalDays`, a page of 100 at a time.
 * - It reads again every charge cancelled over those days: a payment the
 *   provider took on one before its cancel is learnt without its webhook.
 * - It reads again every pending or active Pix Automático authorization: an
 *   end whose webhook was lost still takes the Church back to Pix or boleto.
 * Each state is applied idempotently. A failure never stops the rest; the
 * run then fails with the first, for Timed work's backoff and report.
 */
export class ReconcilePaymentsJob implements TimedJob {
  readonly name = 'billing.reconcile-payments';
  readonly intervalMs: number;
  private readonly paymentProvider: PaymentProvider;
  private readonly chargeRepository: Pick<
    ChargeRepository,
    'listPayableCharges' | 'listChargeableBills' | 'listCancelledCharges'
  >;
  private readonly billCharger: IBillCharger;
  private readonly paymentApplier: IPaymentApplier;
  private readonly pixAutomaticRepository: Pick<
    PixAutomaticRepository,
    'listLiveAuthorizations'
  >;
  private readonly pixAutomaticManager: Pick<
    IPixAutomaticManager,
    'refreshAuthorization'
  >;
  private readonly reversalDays: number;
  private readonly logError: LogError;

  constructor({
    paymentProvider,
    chargeRepository,
    billCharger,
    paymentApplier,
    pixAutomaticRepository,
    pixAutomaticManager,
    policy,
    logError,
  }: ReconcilePaymentsJobDependencies) {
    this.paymentProvider = paymentProvider;
    this.chargeRepository = chargeRepository;
    this.billCharger = billCharger;
    this.paymentApplier = paymentApplier;
    this.pixAutomaticRepository = pixAutomaticRepository;
    this.pixAutomaticManager = pixAutomaticManager;
    this.intervalMs = policy.reconcileIntervalMs;
    this.reversalDays = policy.reconcileReversalDays;
    this.logError = logError;
  }

  async run(): Promise<void> {
    const failures: unknown[] = [];
    await this.readPayableCharges({ failures });
    await this.findLostCharges({ failures });
    await this.readReversals({ failures });
    await this.readCancelledCharges({ failures });
    await this.readLiveAuthorizations({ failures });
    if (failures.length > 0) throw failures[0];
  }

  private async readPayableCharges({
    failures,
  }: ReconcileStepInput): Promise<void> {
    const provider = this.paymentProvider;
    let after: string | undefined;
    do {
      const batch = await this.chargeRepository.listPayableCharges({
        provider: provider.provider,
        limit: RECONCILE_BATCH_SIZE,
        after,
      });
      for (const stored of batch) {
        try {
          const readAt = now();
          const charge = await provider.getCharge({
            chargeId: stored.reference,
          });
          if (!charge) continue;
          await this.paymentApplier.apply({ charge, readAt });
          // A payable charge must not stay on a Bill nobody owes.
          if (charge.state.status === 'payable') {
            await this.billCharger.cancelUnowedCharge({ charge: stored });
          }
        } catch (error) {
          const { billId, reference } = stored;
          this.logError(
            chargeFailureLine({
              job: this.name,
              billId,
              chargeReference: reference,
              error,
            }),
          );
          failures.push(error);
        }
      }
      after = batch.at(-1)?.id;
    } while (after);
  }

  private async findLostCharges({
    failures,
  }: ReconcileStepInput): Promise<void> {
    const minimumChargeCents = this.paymentProvider.minimumChargeCents();
    let after: string | undefined;
    do {
      const batch = await this.chargeRepository.listChargeableBills({
        minimumChargeCents,
        limit: RECONCILE_BATCH_SIZE,
        after,
      });
      for (const bill of batch) {
        try {
          await this.billCharger.chargeBill({ bill });
        } catch (error) {
          const { churchId, billId } = bill;
          this.logError(
            chargeFailureLine({ job: this.name, churchId, billId, error }),
          );
          failures.push(error);
        }
      }
      after = batch.at(-1)?.billId;
    } while (after);
  }

  private async readReversals({ failures }: ReconcileStepInput): Promise<void> {
    const provider = this.paymentProvider;
    const day = today({ instant: now(), timeZone: PROVIDER_TIME_ZONE });
    const changedSince = addCalendarDays({ day, days: -this.reversalDays });
    let cursor: ChangedChargesCursor | null = null;
    do {
      const readAt = now();
      const page = await provider.findChangedCharges({
        statuses: REVERSED,
        changedSince,
        cursor,
        limit: RECONCILE_PAGE_SIZE,
      });
      for (const charge of page.charges) {
        try {
          await this.paymentApplier.apply({ charge, readAt });
        } catch (error) {
          // A charge's reference at the provider is its Bill's id.
          this.logError(
            chargeFailureLine({
              job: this.name,
              billId: charge.reference,
              chargeReference: charge.chargeId,
              error,
            }),
          );
          failures.push(error);
        }
      }
      cursor = page.nextCursor;
    } while (cursor);
  }

  private async readCancelledCharges({
    failures,
  }: ReconcileStepInput): Promise<void> {
    const provider = this.paymentProvider;
    const since = addMinutes({
      instant: now(),
      minutes: -this.reversalDays * MINUTES_PER_DAY,
    });
    let after: string | undefined;
    do {
      const batch = await this.chargeRepository.listCancelledCharges({
        provider: provider.provider,
        since,
        limit: RECONCILE_BATCH_SIZE,
        after,
      });
      for (const stored of batch) {
        try {
          const readAt = now();
          const charge = await provider.getCharge({
            chargeId: stored.reference,
          });
          if (charge) await this.paymentApplier.apply({ charge, readAt });
        } catch (error) {
          const { billId, reference } = stored;
          this.logError(
            chargeFailureLine({
              job: this.name,
              billId,
              chargeReference: reference,
              error,
            }),
          );
          failures.push(error);
        }
      }
      after = batch.at(-1)?.id;
    } while (after);
  }

  private async readLiveAuthorizations({
    failures,
  }: ReconcileStepInput): Promise<void> {
    const provider = this.paymentProvider.provider;
    let after: string | undefined;
    do {
      const batch = await this.pixAutomaticRepository.listLiveAuthorizations({
        provider,
        limit: RECONCILE_BATCH_SIZE,
        after,
      });
      for (const { reference } of batch) {
        try {
          await this.pixAutomaticManager.refreshAuthorization({ reference });
        } catch (error) {
          failures.push(error);
        }
      }
      after = batch.at(-1)?.id;
    } while (after);
  }
}
