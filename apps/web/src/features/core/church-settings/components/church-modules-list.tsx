import { m } from '@church/i18n/messages';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { useSaveChurchModules } from '@/features/core/church-settings/church-modules-queries';
import { ModuleRow } from '@/features/core/church-settings/components/church-module-row';
import type { ModuleNotice } from '@/features/core/church-settings/components/church-module-row.types';
import type {
  IsUnsavedInput,
  ModulesDraft,
  ModulesListProps,
} from '@/features/core/church-settings/components/church-modules-list.types';
import { TermsLink } from '@/features/core/church-settings/components/church-modules-terms';
import type { ChurchModule } from '@/features/core/church-settings/components/module-state-meaning.types';
import { LeaveGuard } from '@/shared/components/leave-guard';
import type { SwitchableModule } from '@/shared/utils/module-state.types';

function isUnsaved({ item, draft }: IsUnsavedInput): boolean {
  const { module, isOn, turningOff, listPriceReais } = item;
  const wanted = draft[module];
  // A Module with no price can't be turned on: such a draft gives way.
  const isPriced = !wanted || listPriceReais !== null;
  return wanted !== undefined && wanted !== isOn && !turningOff && isPriced;
}

function confirmLabel(count: number): string {
  if (count === 0) return m.church_modules_confirm();
  return count === 1
    ? m.church_modules_confirm_one()
    : m.church_modules_confirm_many({ count });
}

/** A flipped switch is a draft; one button confirms them all, and the server's answer is what shows. */
export function ModulesList({
  modules,
  openCycles,
  terms,
  ownerNeededId,
  onChanges,
  proRated,
  turnOnBlocked,
  seesBills,
  setupProgress,
  onModulesChanged,
}: ModulesListProps) {
  const save = useSaveChurchModules({ onModulesChanged });
  const [draft, setDraft] = useState<ModulesDraft>({});
  const [isAccepting, setIsAccepting] = useState(false);
  const [notices, setNotices] = useState<
    Partial<Record<SwitchableModule, ModuleNotice>>
  >({});
  const confirmRef = useRef<HTMLButtonElement>(null);
  const unsaved = modules.filter((item) => isUnsaved({ item, draft }));
  const count = unsaved.length;
  const changes = unsaved.map(({ module, isOn }) => ({ module, isOn: !isOn }));
  const changesKey = JSON.stringify(changes);
  // The next Bill beside the list follows the draft.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key stands for the changes
  useEffect(() => onChanges(changes), [changesKey, onChanges]);
  // A paid Module turns on only with the Terms accepted, before or now.
  const needsTerms =
    terms !== null && !terms.isAccepted && unsaved.some(({ isOn }) => !isOn);
  const accepts = needsTerms && terms.mayAccept && isAccepting;
  const isBlocked = needsTerms && !accepts;

  const overtaken = modules.filter(
    ({ module }) =>
      draft[module] !== undefined &&
      !unsaved.some((item) => item.module === module),
  );
  if (overtaken.length > 0 && !save.isPending) {
    // Made elsewhere meanwhile: the draft goes, and the row says so.
    const kept = { ...draft };
    const said = { ...notices };
    for (const { module } of overtaken) {
      delete kept[module];
      said[module] = 'already-changed';
    }
    setDraft(kept);
    setNotices(said);
  }

  const flip = ({ module, isOn }: ChurchModule) => {
    save.reset();
    setNotices({});
    const { [module]: flipped, ...others } = draft;
    setDraft(
      flipped === undefined ? { ...others, [module]: !isOn } : { ...others },
    );
  };

  const confirm = () => {
    if (count === 0 || save.isPending || isBlocked) return;
    setNotices({});
    const acceptedTermsVersion = accepts ? terms.version : undefined;
    save.mutate(
      { changes, acceptedTermsVersion },
      {
        onSuccess: (answer) => {
          setDraft({});
          // A turn-off that waits isn't done: its row says so.
          if (!answer.modules.some(({ turningOff }) => turningOff)) {
            toast.success(m.church_modules_saved_toast());
          }
        },
      },
    );
  };

  return (
    <>
      <ul className="divide-y divide-border">
        {modules.map((item) => (
          <ModuleRow
            key={item.module}
            item={item}
            openCycles={openCycles}
            isUnsaved={unsaved.includes(item)}
            isSaving={save.isPending}
            notice={notices[item.module]}
            turnOnBlocked={turnOnBlocked}
            seesBills={seesBills}
            setupProgress={setupProgress}
            proRatedCentavos={proRated[item.module]}
            onFlip={() => flip(item)}
            onNotice={(notice) =>
              setNotices({ ...notices, [item.module]: notice })
            }
            onModulesChanged={onModulesChanged}
          />
        ))}
      </ul>
      <div className="space-y-3 border-t pt-4">
        {needsTerms && terms.mayAccept ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Label className="flex min-h-11 items-center gap-3 font-medium text-sm md:min-h-0">
              <Checkbox
                checked={isAccepting}
                onCheckedChange={(checked) => setIsAccepting(checked === true)}
              />
              {m.church_modules_terms_accept({ version: terms.version })}
            </Label>
            <span className="text-sm">
              <TermsLink version={terms.version} />
            </span>
          </div>
        ) : null}
        {save.isError && count > 0 ? (
          <p role="alert" className="text-destructive text-sm">
            {m.church_modules_save_failed()}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button
            ref={confirmRef}
            type="button"
            // Not disabled, so it keeps the focus after a save.
            aria-disabled={count === 0 || save.isPending || isBlocked}
            // Why it waits is said once, in the Terms alert above the list.
            aria-describedby={
              needsTerms && !terms.mayAccept ? ownerNeededId : undefined
            }
            className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50 max-md:min-h-11"
            onClick={confirm}
          >
            {save.isPending ? <Spinner /> : null}
            {save.isPending ? m.church_modules_saving() : confirmLabel(count)}
          </Button>
          {count > 0 && !save.isPending ? (
            <Button
              type="button"
              variant="ghost"
              className="max-md:min-h-11"
              onClick={() => {
                confirmRef.current?.focus();
                save.reset();
                setDraft({});
              }}
            >
              {m.church_modules_undo()}
            </Button>
          ) : null}
        </div>
      </div>
      <LeaveGuard
        shouldBlock={() => count > 0 || save.isPending}
        description={m.church_modules_leave_description()}
      />
    </>
  );
}
