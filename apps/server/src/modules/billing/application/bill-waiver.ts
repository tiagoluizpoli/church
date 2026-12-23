import { now, today } from '@lunalabs/time';
import type {
  AlreadyWaivedInput,
  BillWaiverDependencies,
  CommitWaiverInput,
  IBillWaiver,
  LostWaiverRaceInput,
  WaiveInput,
  WaiveOutcome,
  WaiverPreview,
  WaiverPreviewInput,
} from '../domain/contracts/application/bill-waiver';

/**
 * `operator waive` (spec #1554 section 3). Everything is read again on
 * `--confirm`; the preview is never trusted.
 */
export class BillWaiver implements IBillWaiver {
  private readonly deps: BillWaiverDependencies;

  constructor(deps: BillWaiverDependencies) {
    this.deps = deps;
  }

  async waive(input: WaiveInput): Promise<WaiveOutcome> {
    const { churchRepository, billRepository, chargeRepository } = this.deps;
    const church = await churchRepository.getBySlug({ slug: input.churchSlug });
    const bill = await billRepository.findChurchBillOfMonth({
      churchId: church.id,
      month: input.month,
    });
    if (!bill) return { kind: 'no-bill' };
    if (bill.status === 'forgiven') {
      if (bill.forgivenReason === 'below_minimum') {
        return { kind: 'below-minimum' };
      }
      return this.deps.unitOfWork.run(async (tx) =>
        this.alreadyWaived({ billId: bill.id, church, tx }),
      );
    }
    if (bill.status === 'paid') return { kind: 'paid' };
    if (bill.status === 'nothing-to-pay') return { kind: 'nothing-to-pay' };
    const payable = await chargeRepository.findPayableCharge({
      billId: bill.id,
    });
    const { provider, billCharger } = this.deps;
    if (payable && (provider === 'off' || payable.provider !== provider)) {
      return {
        kind: 'other-provider',
        chargeProvider: payable.provider,
        configured: provider,
      };
    }
    if (!input.confirm) {
      return {
        kind: 'preview',
        preview: await this.previewOf({ church, bill, payable }),
      };
    }
    if (payable && billCharger) {
      let cancelled: boolean;
      try {
        cancelled = await billCharger.cancelAtProvider({
          chargeId: payable.reference,
        });
      } catch (error) {
        return { kind: 'provider-failed', cause: causeOf(error) };
      }
      if (!cancelled) {
        // Applied in its own transaction; a refund since leaves it unpaid.
        const after = await billRepository.findChurchBillOfMonth({
          churchId: church.id,
          month: input.month,
        });
        return after?.status === 'paid'
          ? { kind: 'already-paid' }
          : { kind: 'changed-meanwhile' };
      }
    }
    try {
      return await this.commit({ input, church, bill, payable });
    } catch (error) {
      // Our charge row still says payable: running it again cancels again.
      if (payable) {
        return { kind: 'not-waived-after-cancel', cause: causeOf(error) };
      }
      throw error;
    }
  }

  private commit({
    input,
    church,
    bill,
    payable,
  }: CommitWaiverInput): Promise<WaiveOutcome> {
    const {
      churchAccessRepository,
      chargeRepository,
      operatorActions,
      billingAudienceRepository,
      notifications,
      billSettler,
    } = this.deps;
    const churchId = church.id;
    const billId = bill.id;
    return this.deps.unitOfWork.run(async (tx) => {
      // Church, then Bill: the order every Bill change keeps.
      await churchAccessRepository.lockChurch({ churchId, tx });
      // Locked before the update, so the update's own snapshot sees every
      // charge a Bill-locked writer committed while it waited.
      const locked = await chargeRepository.lockBill({ billId, tx });
      if (!locked || locked.churchId !== churchId) {
        return { kind: 'changed-meanwhile' };
      }
      const waived = await chargeRepository.waiveBill({
        billId,
        chargeId: payable?.id ?? null,
        tx,
      });
      if (!waived) return this.lostRaceOf({ locked, church, tx });
      const at = now();
      if (payable) {
        await chargeRepository.setChargeState({
          chargeId: payable.id,
          state: 'cancelled',
          at,
          tx,
        });
      }
      await operatorActions.record({
        at,
        operatorId: input.operatorId,
        church: { id: churchId, name: church.name },
        kind: 'bill_waived',
        reason: input.reason,
        before: {
          billId,
          month: bill.month.slice(0, 7),
          totalCentavos: bill.totalCentavos,
          status: 'unpaid',
          charge: payable?.reference ?? 'none',
        },
        after: {
          status: 'forgiven',
          forgivenReason: 'waived',
          charge: payable ? 'cancelled' : 'none',
        },
        tx,
      });
      const contacts = await billingAudienceRepository.listBillingContacts({
        churchId,
        tx,
      });
      await notifications.enqueue({
        tx,
        kind: 'bill_waived',
        to: contacts.map((userId) => ({ userId, churchId })),
        data: {
          billId,
          month: bill.month,
          amountCentavos: bill.totalCentavos,
        },
      });
      const settled = await billSettler.settle({ churchId, tx });
      return {
        kind: 'waived',
        month: bill.month,
        totalCentavos: bill.totalCentavos,
        settled: settled.kind,
      };
    });
  }

  /** The update matched nothing: the Bill, read under its lock, says why. */
  private async lostRaceOf({
    locked,
    church,
    tx,
  }: LostWaiverRaceInput): Promise<WaiveOutcome> {
    if (locked.status === 'forgiven') {
      return this.alreadyWaived({ billId: locked.billId, church, tx });
    }
    if (locked.status === 'paid') return { kind: 'paid-meanwhile' };
    return { kind: 'changed-meanwhile' };
  }

  private async alreadyWaived({
    billId,
    church,
    tx,
  }: AlreadyWaivedInput): Promise<WaiveOutcome> {
    const at = await this.deps.operatorActions.findBillWaivedAt({ billId, tx });
    return {
      kind: 'already-waived',
      on: at && today({ instant: at, timeZone: church.timezone }),
    };
  }

  private async previewOf({
    church,
    bill,
    payable,
  }: WaiverPreviewInput): Promise<WaiverPreview> {
    const { churchModuleRepository, billingStanding, logError } = this.deps;
    const modules = await churchModuleRepository.list({ churchId: church.id });
    // The same overdue rule settle asks, so the preview says what it will do.
    const { overdueBills } = await billingStanding.getStanding({
      churchId: church.id,
      logError,
    });
    return {
      month: bill.month,
      totalCentavos: bill.totalCentavos,
      dueOn: bill.dueOn,
      overdue: overdueBills.some(({ billId }) => billId === bill.id),
      charge: payable && {
        provider: payable.provider,
        kind: payable.kind,
        state: payable.state,
      },
      locked: modules.some(({ lockedSince }) => lockedSince !== null),
      lockWaiting: modules.some(({ lockWaiting }) => lockWaiting !== null),
      automaticTurnOffWaiting: modules.some(
        ({ turningOff }) => turningOff?.kind === 'automatic',
      ),
      otherBillOverdue: overdueBills.some(({ billId }) => billId !== bill.id),
    };
  }
}

function causeOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
