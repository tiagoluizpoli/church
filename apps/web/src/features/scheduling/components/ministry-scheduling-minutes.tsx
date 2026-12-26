import { MAX_MINISTRY_MINUTES } from '@church/domain-rules/ministry-minutes';
import { m } from '@church/i18n/messages';
import { type FormEvent, useEffect, useRef, useState } from 'react';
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
import { useSaveMinistryMinutes } from '@/features/scheduling/hooks/use-ministry-scheduling';
import type { SaveMinutesInput } from '@/features/scheduling/hooks/use-ministry-scheduling.types';
import { LeaveGuard } from '@/shared/components/leave-guard';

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
}: MinistrySchedulingMinutesProps) {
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

  // Read-only, not disabled, while saving: the focus stays where it was.
  const fieldProps = {
    inputMode: 'numeric',
    autoComplete: 'off',
    disabled: !canChange,
    readOnly: save.isPending,
    className: 'max-md:h-11 max-md:text-sm',
  } as const;

  return (
    <form ref={formRef} className="space-y-3" noValidate onSubmit={submit}>
      {/* Two columns by the card's width: beside the name card it can be narrow. */}
      <div className="@container">
        <div className="grid @md:grid-cols-2 gap-4">
          <IconInputField
            {...fieldProps}
            label={m.ministry_module_prep_minutes_label()}
            hint={m.ministry_module_prep_minutes_hint()}
            error={refusal.prepMinutes}
            value={shown.prepMinutes}
            onChange={(event) =>
              edit({ field: 'prepMinutes', text: event.target.value })
            }
          />
          <IconInputField
            {...fieldProps}
            label={m.ministry_module_wrap_up_minutes_label()}
            hint={m.ministry_module_wrap_up_minutes_hint()}
            error={refusal.wrapUpMinutes}
            value={shown.wrapUpMinutes}
            onChange={(event) =>
              edit({ field: 'wrapUpMinutes', text: event.target.value })
            }
          />
        </div>
      </div>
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
      <LeaveGuard
        shouldBlock={() => isDirty || save.isPending}
        description={m.ministry_module_minutes_leave_description()}
      />
    </form>
  );
}
