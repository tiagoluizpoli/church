import { isCalendarDay, parseCalendarDay } from '@lunalabs/time';
import { printable } from './printable';
import type {
  CourtesyOutcome,
  CourtesyPlan,
  IBillingCourtesy,
} from '@/modules/billing/domain/contracts/application/billing-courtesy';

export interface CourtesyCommandInput {
  courtesy: IBillingCourtesy;
  command: 'grant-courtesy' | 'end-courtesy';
  /** The Church's slug. */
  church: string;
  /** `--until` for grant-courtesy, `--on` for end-courtesy; unset is open-ended, or the earliest end. */
  day: string | undefined;
  operatorId: string;
  /** Already checked by the operator script. */
  reason: string;
  confirm: boolean;
}

/** `yyyy-MM` as the operator writes a month. */
const monthOf = (day: string) => day.slice(0, 7);

/**
 * grant-courtesy and end-courtesy: the answer's lines, or an error (exit 1)
 * for a refused day. Without `confirm` they only preview.
 */
export async function courtesyCommand({
  courtesy,
  command,
  church,
  day,
  operatorId,
  reason,
  confirm,
}: CourtesyCommandInput): Promise<string[]> {
  if (day !== undefined && !isCalendarDay({ value: day })) {
    throw new Error(`Expected a day as YYYY-MM-DD, not "${day}".`);
  }
  const parsed = day === undefined ? null : parseCalendarDay({ value: day });
  const base = { church, operatorId, reason, confirm };
  const outcome =
    command === 'grant-courtesy'
      ? await courtesy.grant({ ...base, until: parsed })
      : await courtesy.end({ ...base, on: parsed });
  return linesOf({ outcome, command });
}

interface LinesOfInput {
  outcome: CourtesyOutcome;
  command: CourtesyCommandInput['command'];
}

function linesOf({ outcome, command }: LinesOfInput): string[] {
  switch (outcome.kind) {
    case 'too-soon':
      throw new Error(`Earliest end: ${outcome.earliest}`);
    case 'later':
      throw new Error('Use grant-courtesy to extend.');
    case 'none':
      return ['No Courtesy in force. Nothing changed.'];
    case 'unchanged':
      return [
        outcome.until === null
          ? 'Courtesy already in force with no end. Nothing changed.'
          : `Courtesy already in force until ${outcome.until}. Nothing changed.`,
      ];
    case 'planned':
      return [
        `Preview: nothing changed. Run again with --confirm to ${command === 'grant-courtesy' ? 'grant' : 'end'} it.`,
        ...planLines(outcome.plan),
      ];
    case 'done': {
      const name = printable(outcome.plan.churchName);
      return [
        command === 'end-courtesy'
          ? `Courtesy of ${name} now ends on ${outcome.plan.until}.`
          : outcome.plan.running
            ? `Courtesy of ${name} changed.`
            : `Courtesy granted to ${name}.`,
        ...planLines(outcome.plan),
      ];
    }
  }
}

function planLines(plan: CourtesyPlan): string[] {
  return [
    `Church: ${printable(plan.churchName)}.`,
    plan.firstFreeMonth === null
      ? 'No month is free.'
      : `First free month: ${monthOf(plan.firstFreeMonth)}.`,
    plan.until === null ? 'End: none (open-ended).' : `End: ${plan.until}.`,
    plan.firstBillOn === null
      ? 'First Bill after it: none while open-ended.'
      : `First Bill after it: ${plan.firstBillOn}.`,
    ...(plan.stillBilledMonth === null
      ? []
      : [`${monthOf(plan.stillBilledMonth)} will still be billed.`]),
    ...plan.unpaidBills.map(
      ({ month, totalCentavos, overdue }) =>
        `Unpaid Bill of ${monthOf(month)}, R$ ${(totalCentavos / 100).toFixed(2)},${overdue ? ' (overdue)' : ''} stays owed: waive it separately.`,
    ),
    ...(plan.lockedModules.length === 0
      ? []
      : [
          `Locked: ${plan.lockedModules.join(', ')}. The Lock stays; locked Modules are turned off on the 1st.`,
        ]),
    ...(plan.lockWaitingModules.length === 0
      ? []
      : [
          `A Lock waits: ${plan.lockWaitingModules.join(', ')}. It still applies: the Lock stays, and locked Modules are turned off on the 1st.`,
        ]),
  ];
}
