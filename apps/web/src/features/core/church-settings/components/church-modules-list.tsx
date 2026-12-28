import { m } from '@church/i18n/messages';
import { useState } from 'react';
import { toast } from 'sonner';
import { useSaveChurchModules } from '@/features/core/church-settings/church-modules-queries';
import { ModuleRow } from '@/features/core/church-settings/components/church-module-row';
import type { ModulesListProps } from '@/features/core/church-settings/components/church-modules-list.types';
import { ModuleChangeWindow } from '@/features/core/church-settings/components/module-change-window';

/** A switch asks and its window confirms, one Module at a time; the server's answer is what shows. */
export function ModulesList({
  modules,
  memberRange,
  openCycles,
  terms,
  turnOnBlocked,
  seesBills,
  bills,
  asked,
  onAsked,
  payment,
  setupProgress,
  onModulesChanged,
}: ModulesListProps) {
  const save = useSaveChurchModules({ onModulesChanged });
  const [isAccepting, setIsAccepting] = useState(false);
  const askedItem = modules.find(
    ({ module }) => module === asked?.change.module,
  );

  const confirm = () => {
    if (!asked || save.isPending) return;
    const { change } = asked;
    const accepts = change.isOn && terms?.isAccepted === false && isAccepting;
    save.mutate(
      {
        changes: [change],
        acceptedTermsVersion: accepts ? terms.version : undefined,
      },
      {
        onSuccess: (answer) => {
          onAsked({ change, isOpen: false });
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
            turnOnBlocked={turnOnBlocked}
            seesBills={seesBills}
            overdueBills={bills?.overdue}
            setupProgress={setupProgress}
            onFlip={() => {
              save.reset();
              setIsAccepting(false);
              onAsked({
                change: { module: item.module, isOn: !item.isOn },
                isOpen: true,
              });
            }}
            onModulesChanged={onModulesChanged}
          />
        ))}
      </ul>
      {asked && askedItem ? (
        <ModuleChangeWindow
          asked={asked}
          item={askedItem}
          memberRange={memberRange}
          openCycles={openCycles}
          terms={terms}
          turnOnBlocked={turnOnBlocked}
          seesBills={seesBills}
          bills={bills}
          payment={payment}
          save={save}
          isAccepting={isAccepting}
          onAccepting={setIsAccepting}
          onConfirm={confirm}
          onClose={() => onAsked({ ...asked, isOpen: false })}
        />
      ) : null}
    </>
  );
}
