import { m } from '@church/i18n/messages';
import { Info, TriangleAlert } from 'lucide-react';
import { percentOf } from '../../../utils/builder/assignment-proposal.utils';
import { staffingStatusClasses } from '../../../utils/builder/cycle-builder-staffing.utils';
import type {
  AttentionTagProps,
  CoverageMeterProps,
  InformativeReasonInput,
  LoadOrdinalProps,
  LoadTagProps,
  PersonToggleProps,
  PickNotesProps,
  ReasonLinesInput,
  ReasonPopoverProps,
} from './proposal-parts.types';
import { Button } from '@/components/ui/button';
import { useFormControlSize } from '@/components/ui/form-control-size';
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export type { RovingProps } from './proposal-parts.types';

/** The Staffing Meter read as a change: filled to the result, with a notch
 * where the board stands today. The fill token keeps 3:1 against the
 * track and the surface in both themes. */
export function CoverageMeter({
  coverage,
  compactOnPhone = false,
  className,
}: CoverageMeterProps) {
  const { required, before, after } = coverage;
  const beforePercent = percentOf({ covered: before, required });
  const afterPercent = percentOf({ covered: after, required });
  const status = staffingStatusClasses({
    percent: afterPercent,
    hasRequirement: required > 0,
  });
  return (
    <span className={cn('flex items-center gap-3', className)}>
      <span className="sr-only">
        {m.builder_proposal_coverage_change({
          before: beforePercent,
          after: afterPercent,
        })}
      </span>
      <span aria-hidden className="whitespace-nowrap text-sm tabular-nums">
        <span className="text-muted-foreground">{beforePercent}% → </span>
        <span className={cn('font-semibold', status.text)}>
          {afterPercent}%
        </span>
      </span>
      <span
        aria-hidden
        className={cn(
          'relative h-1.5 min-w-16 flex-1 overflow-hidden rounded-full bg-muted',
          compactOnPhone && 'max-md:hidden',
        )}
      >
        <span
          className={cn(
            'absolute inset-y-0 left-0 transition-[width] duration-300 ease-out',
            status.bar,
          )}
          style={{ width: `${afterPercent}%` }}
        />
        {beforePercent > 0 && beforePercent < afterPercent && (
          <span
            className="absolute inset-y-0 w-0.5 bg-popover"
            style={{ left: `${beforePercent}%` }}
          />
        )}
      </span>
    </span>
  );
}

/** Needs-attention amber (DESIGN.md): a pick worth a second look. */
export function AttentionTag({ strong = false, children }: AttentionTagProps) {
  return (
    <span
      className={cn(
        'radius-control inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap px-2 align-middle text-xs',
        strong
          ? 'bg-amber-500/25 font-semibold text-amber-900 ring-1 ring-amber-600/50 ring-inset dark:bg-amber-400/25 dark:text-amber-100'
          : 'bg-amber-500/12 text-amber-800 dark:bg-amber-400/15 dark:text-amber-200',
      )}
    >
      {strong && <TriangleAlert aria-hidden className="size-3.5" />}
      {children}
    </span>
  );
}

/** One load wording everywhere: rows, the volunteers tab and the legend. */
export function LoadTag({ total, severeLoad }: LoadTagProps) {
  return (
    <AttentionTag strong={total >= severeLoad}>
      {m.builder_proposal_tag_total({ count: total })}
    </AttentionTag>
  );
}

/** The reason in a few words, only when it tells the leader something:
 * when the pick was made, the person could serve almost nowhere else. */
function informativeReason({
  reason: { eligibleShiftCount },
}: InformativeReasonInput): string | null {
  if (eligibleShiftCount === 1)
    return m.builder_proposal_reason_short_one_shift();
  if (eligibleShiftCount === 2)
    return m.builder_proposal_reason_short_few_shifts({ count: 2 });
  return null;
}

/** "3ª de 14" on every pick of a heavy-load person: muted before the
 * line, amber from it, strong for the clear outlier. */
export function LoadOrdinal({
  ordinal,
  total,
  heavyLoad,
  severeLoad,
}: LoadOrdinalProps) {
  const text = (
    <>
      <span aria-hidden>
        {m.builder_proposal_load_ordinal({ ordinal, total })}
      </span>
      <span className="sr-only">
        {m.builder_proposal_load_ordinal_label({ ordinal, total })}
      </span>
    </>
  );
  if (ordinal < heavyLoad)
    return (
      <span className="shrink-0 text-muted-foreground tabular-nums">
        {text}
      </span>
    );
  return <AttentionTag strong={total >= severeLoad}>{text}</AttentionTag>;
}

/** What is worth a look about a pick, in one cell: the amber tags, then a
 * short reason when it is informative. */
export function PickNotes({
  addition,
  ordinal,
  total,
  heavyLoad,
  severeLoad,
}: PickNotesProps) {
  const onlyOption = addition.reason.needCandidateCount === 1;
  const heavyPerson = ordinal !== undefined && total >= heavyLoad;
  const reason = informativeReason(addition);
  if (!(onlyOption || heavyPerson || reason)) return null;
  return (
    <span className="flex min-w-0 items-center gap-2">
      {onlyOption && (
        <AttentionTag>{m.builder_proposal_only_option()}</AttentionTag>
      )}
      {heavyPerson && (
        <LoadOrdinal
          ordinal={ordinal}
          total={total}
          heavyLoad={heavyLoad}
          severeLoad={severeLoad}
        />
      )}
      {reason && (
        <span className="truncate text-muted-foreground">{reason}</span>
      )}
    </span>
  );
}

function reasonLines({
  reason: { eligibleShiftCount, needCandidateCount, decidedBy },
  ordinal,
  total,
  heavyLoad,
}: ReasonLinesInput): string[] {
  return [
    needCandidateCount === 1
      ? m.builder_proposal_reason_need_one()
      : m.builder_proposal_reason_need_many({ count: needCandidateCount }),
    eligibleShiftCount === 1
      ? m.builder_proposal_reason_shifts_one()
      : m.builder_proposal_reason_shifts_many({ count: eligibleShiftCount }),
    ...(decidedBy === 'fewest_eligible_shifts'
      ? [m.builder_proposal_reason_scarcity()]
      : decidedBy === 'fewest_cycle_assignments'
        ? [m.builder_proposal_reason_workload()]
        : decidedBy === 'stable_order'
          ? [m.builder_proposal_reason_stable()]
          : []),
    ...(ordinal !== undefined && ordinal >= heavyLoad
      ? [m.builder_proposal_reason_load({ ordinal, total })]
      : []),
  ];
}

/** The full reason on click (never hover-only), so the row keeps one line. */
export function ReasonPopover({ name, roving, ...input }: ReasonPopoverProps) {
  const touch = useFormControlSize() === 'touch';
  const label = m.builder_proposal_why_for({ name });
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size={touch ? 'icon-touch' : 'icon'}
            aria-label={label}
            className="text-muted-foreground hover:text-foreground"
            {...roving}
          />
        }
      >
        <Info />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 gap-2 p-3 text-sm">
        <PopoverTitle className="font-semibold text-sm">{label}</PopoverTitle>
        <ul className="list-disc space-y-1 ps-4 text-sm/relaxed">
          {reasonLines(input).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/** Remove (or put back) all of one person's picks: a short visible label,
 * the full sentence for assistive tech, and the control's default size. */
export function PersonToggle({
  name,
  allOut,
  locked,
  onToggle,
  className,
}: PersonToggleProps) {
  // Compact in a row on a desktop; 44px in the phone drawer.
  const size = useFormControlSize() === 'touch' ? 'touch' : 'sm';
  return (
    <Button
      variant="outline"
      size={size}
      disabled={locked}
      aria-label={
        allOut
          ? m.builder_proposal_include_volunteer({ name })
          : m.builder_proposal_exclude_volunteer({ name })
      }
      onClick={onToggle}
      className={className}
    >
      {allOut
        ? m.builder_proposal_include_short()
        : m.builder_proposal_exclude_short()}
    </Button>
  );
}
