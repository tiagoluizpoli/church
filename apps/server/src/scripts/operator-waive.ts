import { isCalendarDay, parseCalendarDay } from '@lunalabs/time';
import { printable } from './printable';
import type {
  IBillWaiver,
  WaivedChurch,
  WaiveOutcome,
  WaiverPreview,
} from '@/modules/billing/domain/contracts/application/bill-waiver';

const MONTH = /^\d{4}-\d{2}$/;

export interface OperatorWaiveInput {
  waiver: IBillWaiver;
  churchSlug: string;
  /** `yyyy-MM`, as typed. */
  month: string;
  operatorId: string;
  reason: string;
  confirm: boolean;
}

/**
 * `operator waive`: an answer that changed nothing or waived the Bill is
 * printed (exit 0); every other answer is thrown (exit 1), after any commit.
 */
export async function operatorWaive({
  waiver,
  churchSlug,
  month,
  operatorId,
  reason,
  confirm,
}: OperatorWaiveInput): Promise<void> {
  const firstDay = `${month}-01`;
  if (!MONTH.test(month) || !isCalendarDay({ value: firstDay })) {
    throw new Error(`--month must be yyyy-MM, not "${month}".`);
  }
  const outcome = await waiver.waive({
    churchSlug,
    month: parseCalendarDay({ value: firstDay }),
    operatorId,
    reason,
    confirm,
  });
  console.log(answerOf({ outcome, month }));
}

interface AnswerOfInput {
  outcome: WaiveOutcome;
  month: string;
}

function answerOf({ outcome, month }: AnswerOfInput): string {
  switch (outcome.kind) {
    case 'preview':
      return previewOf({ preview: outcome.preview, month });
    case 'waived': {
      const unlock =
        outcome.settled === 'unlocked'
          ? ' Church unlocked.'
          : outcome.settled === 'overdue'
            ? ' Another Bill is still overdue: any Lock stays.'
            : '';
      return [
        churchLine(outcome.church),
        `Bill ${month} waived: ${reais(outcome.totalCentavos)}.${unlock}`,
      ].join('\n');
    }
    case 'already-waived':
      return outcome.on
        ? `Already waived on ${outcome.on}. Nothing changed.`
        : 'Already waived. Nothing changed.';
    case 'below-minimum':
      return "Already forgiven: below the provider's minimum. Nothing changed.";
    case 'paid':
      throw new Error('Bill is paid; not waived.');
    case 'nothing-to-pay':
      throw new Error('Bill is R$ 0; nothing to waive.');
    case 'no-bill':
      throw new Error(`No Bill for ${month}.`);
    case 'other-provider':
      throw new Error(
        `Charge belongs to ${outcome.chargeProvider}; configured provider is ${outcome.configured}. Nothing changed.`,
      );
    case 'provider-failed':
      throw new Error(
        `Nothing changed. Run it again.\nCause: ${outcome.cause}`,
      );
    case 'already-paid':
      throw new Error('Bill was already paid; not waived.');
    case 'paid-meanwhile':
      throw new Error('Bill was paid meanwhile; not waived.');
    case 'changed-meanwhile':
      throw new Error('The Bill changed meanwhile. Run it again.');
    case 'not-waived':
      throw new Error(
        `Not waived: the Bill is unchanged.\nCause: ${outcome.cause}`,
      );
    case 'not-waived-after-cancel':
      throw new Error(
        `Not waived: the charge is cancelled, and the Bill stays unpaid and gets a new charge. Run it again once the cause is fixed.\nCause: ${outcome.cause}`,
      );
  }
}

interface PreviewOfInput {
  preview: WaiverPreview;
  month: string;
}

function previewOf({ preview, month }: PreviewOfInput): string {
  const { charge } = preview;
  const lockApplies =
    preview.locked || preview.lockWaiting || preview.automaticTurnOffWaiting;
  const lock = preview.locked
    ? 'locked'
    : preview.lockWaiting
      ? 'a Lock waits'
      : 'none';
  const turnOff = preview.automaticTurnOffWaiting
    ? '; an automatic turn-off waits'
    : '';
  const outcome = !lockApplies
    ? 'Will be waived.'
    : preview.otherBillOverdue
      ? 'Will be waived; another Bill is overdue, so the Lock stays.'
      : 'Will be waived; Church will be unlocked.';
  return [
    churchLine(preview.church),
    `Bill ${month}: ${reais(preview.totalCentavos)}, unpaid, due ${preview.dueOn}, overdue: ${preview.overdue ? 'yes' : 'no'}.`,
    charge
      ? `Charge: ${charge.provider}, ${charge.kind}, ${charge.state}.`
      : 'Charge: none.',
    `Lock: ${lock}${turnOff}.`,
    outcome,
    ...(charge
      ? ['A boleto paid in the last days may still arrive; see the runbook.']
      : []),
    'Nothing changed. Run it again with --confirm to waive it.',
  ].join('\n');
}

/** The Church the slug resolved to, so a typo naming another one shows. */
function churchLine({ name, slug }: WaivedChurch): string {
  return `Church: ${printable(name)} (${slug}).`;
}

export function reais(centavos: number): string {
  return `R$ ${(centavos / 100).toFixed(2)}`;
}
