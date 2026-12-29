import { MAX_MINISTRY_MINUTES } from '@church/domain-rules/ministry-minutes';
import { m } from '@church/i18n/messages';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { IconInputField } from '@/components/icon-input-field';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type {
  EditMinutesInput,
  MinistrySchedulingMinutesProps,
  MinutesDraft,
  MinutesField,
  MinutesRefusal,
} from '@/features/scheduling/components/ministry-scheduling-minutes.types';
import {
  formatTimeRange,
  movedTimeOfDay,
} from '@/features/scheduling/components/usual-setup/usual-setup.utils';
import { useUsualSetup } from '@/features/scheduling/components/usual-setup/usual-setup-queries';
import { useSaveMinistryMinutes } from '@/features/scheduling/hooks/use-ministry-scheduling';
import type { SaveMinutesInput } from '@/features/scheduling/hooks/use-ministry-scheduling.types';
import { useReportDraft } from '@/features/scheduling/hooks/use-report-draft';

const FIELDS: readonly MinutesField[] = ['prepMinutes', 'wrapUpMinutes'];
const WHOLE_NUMBER = /^\d+$/;

/** The typed text as whole minutes within the shared limit, or undefined. */
function toMinutes(text: string): number | undefined {
  const trimmed = text.trim();
  if (!WHOLE_NUMBER.test(trimmed)) return undefined;
  const minutes = Number(trimmed);
  return minutes <= MAX_MINISTRY_MINUTES ? minutes : undefined;
}

/**
 * Prep and Wrap-up time. Typing stages a draft of the fields typed in, and
 * only Salvar sends them, so the switch never carries it. Mounted only while
 * serving or Encerrando: once the Ministry has stopped, the draft is gone.
 */
export function MinistrySchedulingMinutes({
  ministryId,
  prepMinutes,
  wrapUpMinutes,
  canChange,
  onDraftChange,
}: MinistrySchedulingMinutesProps) {
  const headingId = useId();
  const save = useSaveMinistryMinutes({ ministryId });
  // Only the fields typed in: a read or an answer never replaces them, and an
  // untyped field keeps following the read.
  const [draft, setDraft] = useState<Partial<MinutesDraft>>({});
  const [refusal, setRefusal] = useState<MinutesRefusal>({});
  // Bumped by each refused Salvar, so focus follows even a repeat refusal.
  const [refusedSaves, setRefusedSaves] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const saved: MinutesDraft = {
    prepMinutes: String(prepMinutes),
    wrapUpMinutes: String(wrapUpMinutes),
  };
  const shown: MinutesDraft = { ...saved, ...draft };
  const changed = FIELDS.filter(
    (field) => draft[field] !== undefined && draft[field] !== saved[field],
  );
  const isDirty = changed.length > 0;
  const isLocked = !isDirty || save.isPending;
  useReportDraft({ hasDraft: isDirty || save.isPending, onDraftChange });

  // The first refused field takes focus.
  useEffect(() => {
    if (refusedSaves === 0) return;
    const invalid = formRef.current?.querySelector('[aria-invalid="true"]');
    if (invalid instanceof HTMLElement) invalid.focus();
  }, [refusedSaves]);

  const edit = ({ field, text }: EditMinutesInput) => {
    if (save.isError) save.reset();
    setRefusal((current) => ({ ...current, [field]: undefined }));
    setDraft((current) => ({ ...current, [field]: text }));
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isLocked) return;
    const minutes: SaveMinutesInput = {};
    const refused: MinutesRefusal = {};
    for (const field of changed) {
      const value = toMinutes(shown[field]);
      if (value === undefined)
        refused[field] = m.ministry_module_minutes_invalid({
          max: MAX_MINISTRY_MINUTES,
        });
      else minutes[field] = value;
    }
    if (Object.keys(refused).length > 0) {
      setRefusal(refused);
      setRefusedSaves((count) => count + 1);
      return;
    }
    save.mutate(minutes, {
      onSuccess: () => {
        setDraft({});
        toast.success(m.ministry_module_minutes_saved_toast());
      },
    });
  };

  // What the minutes mean, on the first time the Ministry serves.
  const example = useUsualSetup({ ministryId }).data?.blocks.find(
    ({ entry }) => entry?.serves,
  );
  const typed = {
    prepMinutes: toMinutes(shown.prepMinutes),
    wrapUpMinutes: toMinutes(shown.wrapUpMinutes),
  };

  // Read-only, not disabled, while saving: the focus stays where it was.
  const fieldProps = {
    inputMode: 'numeric',
    autoComplete: 'off',
    disabled: !canChange,
    readOnly: save.isPending,
    className: 'max-md:h-11 max-md:text-sm',
  } as const;

  return (
    <form
      ref={formRef}
      aria-labelledby={headingId}
      className="min-w-0 space-y-4"
      noValidate
      onSubmit={submit}
    >
      <div className="space-y-1">
        <h3 id={headingId} className="workspace-section-title">
          {m.ministry_module_minutes_title()}
        </h3>
        <p className="max-w-[72ch] text-muted-foreground text-sm">
          {m.ministry_module_minutes_description()}
        </p>
      </div>
      {/* Two columns by the form's own width: beside the times it is narrow. */}
      <div className="@container">
        <div className="grid max-w-xl @sm:grid-cols-2 items-end gap-4">
          <IconInputField
            {...fieldProps}
            label={m.ministry_module_prep_minutes_label()}
            error={refusal.prepMinutes}
            value={shown.prepMinutes}
            onChange={(event) =>
              edit({ field: 'prepMinutes', text: event.target.value })
            }
          />
          <IconInputField
            {...fieldProps}
            label={m.ministry_module_wrap_up_minutes_label()}
            error={refusal.wrapUpMinutes}
            value={shown.wrapUpMinutes}
            onChange={(event) =>
              edit({ field: 'wrapUpMinutes', text: event.target.value })
            }
          />
        </div>
      </div>
      {example &&
      typed.prepMinutes !== undefined &&
      typed.wrapUpMinutes !== undefined ? (
        <p className="text-sm" aria-live="polite">
          {m.ministry_module_minutes_example({
            block: example.label,
            range: formatTimeRange(example),
            from: movedTimeOfDay({
              time: example.startTime,
              minutes: -typed.prepMinutes,
            }),
            to: movedTimeOfDay({
              time: example.endTime,
              minutes: typed.wrapUpMinutes,
            }),
          })}
        </p>
      ) : null}
      {save.isError ? (
        <p role="alert" className="text-destructive text-sm">
          {m.ministry_module_volunteer_scheduling_save_failed()}
        </p>
      ) : null}
      {canChange ? (
        // aria-disabled (not disabled) keeps Salvar focusable through a save.
        <Button
          type="submit"
          className="aria-disabled:opacity-50 max-md:min-h-11"
          aria-disabled={isLocked || undefined}
        >
          {save.isPending ? <Spinner /> : null}
          {save.isPending
            ? m.ministry_settings_saving()
            : m.ministry_settings_save()}
        </Button>
      ) : null}
    </form>
  );
}
