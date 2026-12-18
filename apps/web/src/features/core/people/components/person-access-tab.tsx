import { m } from '@church/i18n/messages';
import { Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import './person-access.css';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { AccessRoleChip } from '@/features/core/people/components/access-role-chip';
import {
  accessRoleName,
  isChurchRole,
} from '@/features/core/people/components/access-roles';
import { ChangeMinistryAccessDialog } from '@/features/core/people/components/change-ministry-access-dialog';
import { GiveRoleDialog } from '@/features/core/people/components/give-role-dialog';
import type { MemberDetailProps } from '@/features/core/people/components/member-detail-page.types';
import type {
  AccessDialog,
  AccessPlace,
  PersonAccessPanelProps,
} from '@/features/core/people/components/person-access-tab.types';
import { TakeRoleDialog } from '@/features/core/people/components/take-role-dialog';
import { randomId } from '@/shared/utils/id';

const CHURCH_LINE = 'church';
/** Past the dialogs' 100ms exit, which gives focus back to the button that opened them. */
const FOCUS_SETTLE_MS = 200;

/** Acesso e configurações: the Access Roles the person holds, in the Church and in each Ministry. */
export function PersonAccessTab({ person }: MemberDetailProps) {
  const access = person.churchAccess;
  return access ? <PersonAccessPanel person={person} access={access} /> : null;
}

function PersonAccessPanel({ person, access }: PersonAccessPanelProps) {
  const { name, ministries } = person;
  const { canGiveRoles, isOwner, isSelf, roles } = access;
  const [dialog, setDialog] = useState<AccessDialog | null>(null);
  const [open, setOpen] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);

  const show = (next: AccessDialog) => {
    setDialog(next);
    setOpen(true);
  };
  const give = (ministryId?: string) =>
    show({ kind: 'give', ministryId, opening: randomId() });

  // A role taken away removes the button that had focus; keep the reader in the tab.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the person is read again
  useEffect(() => {
    if (!dialog) return;
    const timer = setTimeout(() => {
      if (document.activeElement === document.body) sectionRef.current?.focus();
    }, FOCUS_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [person]);

  const removalName = (role: string) =>
    isSelf
      ? m.person_access_drop_named({ role })
      : m.person_access_take({ role, name });

  const churchChips = () =>
    roles.length === 0 ? (
      <span className="text-muted-foreground text-sm">
        {m.person_access_none()}
      </span>
    ) : (
      roles.map(({ role, canTakeAway }) => {
        const label = accessRoleName(role);
        return (
          <AccessRoleChip
            key={role}
            label={label}
            removal={
              canTakeAway && isChurchRole(role)
                ? {
                    name: removalName(label),
                    isOwn: isSelf,
                    onRemove: () => show({ kind: 'take', role }),
                  }
                : undefined
            }
          />
        );
      })
    );

  const ministryChips = (card: NonNullable<AccessPlace['card']>) => {
    const { ministryName: ministry } = card;
    const leads = card.ministryAccessLevel === 'leader';
    const leader = m.ministry_access_level_leader();
    const canRemove = card.canChangeMinistryAccess || card.canDropLeadership;
    return (
      <>
        {leads ? (
          <AccessRoleChip
            label={leader}
            removal={
              canRemove
                ? {
                    name: removalName(
                      m.person_access_role_in({ role: leader, ministry }),
                    ),
                    isOwn: isSelf,
                    onRemove: () => show({ kind: 'level', card }),
                  }
                : undefined
            }
          />
        ) : null}
        <Badge variant="outline" className="access-chip text-muted-foreground">
          {m.ministry_access_level_volunteer()}
        </Badge>
        {/* Where they lead already there is no other role to give. */}
        {!leads && card.canChangeMinistryAccess ? (
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            className="max-md:size-11"
            aria-label={m.person_access_give_in({ ministry })}
            onClick={() => give(card.ministryId)}
          >
            <Plus aria-hidden="true" />
          </Button>
        ) : null}
      </>
    );
  };

  const chips = ({ card }: AccessPlace) => (
    <div className="access-chips">
      {card ? ministryChips(card) : churchChips()}
    </div>
  );
  const places: AccessPlace[] = [
    { id: CHURCH_LINE, name: m.person_access_church() },
    ...ministries.map((card) => ({
      id: card.ministryId,
      name: card.ministryName,
      card,
    })),
  ];
  const dialogProps = { person, access, open, onOpenChange: setOpen };

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-labelledby="person-access"
      className="space-y-4 outline-none"
    >
      <h2 id="person-access" className="sr-only">
        {m.person_access_title()}
      </h2>
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-3">
        <div className="max-w-[72ch] space-y-1 text-muted-foreground text-sm">
          {isOwner ? (
            <p>
              {isSelf
                ? m.person_access_help_owner_self()
                : m.person_access_help_owner()}
            </p>
          ) : null}
          <p>{m.person_access_note()}</p>
        </div>
        {canGiveRoles ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ms-auto min-h-11 md:min-h-0"
            onClick={() => give()}
          >
            <Plus aria-hidden="true" />
            {m.person_access_give()}
          </Button>
        ) : null}
      </div>
      <Card className="surface-panel">
        <CardContent>
          <DataTable
            aria-label={m.person_access_list_label({ name })}
            columns={[
              {
                id: 'place',
                name: m.person_access_column_place(),
                isRowHeader: true,
              },
              { id: 'roles', name: m.person_access_column_roles() },
            ]}
            items={places}
            rowId={({ item }) => item.id}
            mobileListTestId="person-access-mobile-list"
            renderCell={({ item, column }) =>
              column.id === 'place' ? (
                <span className="truncate font-medium">{item.name}</span>
              ) : (
                chips(item)
              )
            }
            renderMobileCard={({ item }) => (
              <div className="surface-subtle workspace-panel space-y-2">
                <p className="font-semibold text-base">{item.name}</p>
                {chips(item)}
              </div>
            )}
          />
        </CardContent>
      </Card>
      {dialog?.kind === 'give' ? (
        <GiveRoleDialog
          key={dialog.opening}
          {...dialogProps}
          initialMinistryId={dialog.ministryId}
          onLead={(card) => show({ kind: 'level', card })}
        />
      ) : null}
      {dialog?.kind === 'take' ? (
        <TakeRoleDialog {...dialogProps} role={dialog.role} />
      ) : null}
      {dialog?.kind === 'level' ? (
        <ChangeMinistryAccessDialog
          memberId={person.id}
          personName={name}
          card={dialog.card}
          isSelf={isSelf}
          drop={isSelf ? { canTakeBack: canGiveRoles } : undefined}
          open={open}
          onOpenChange={setOpen}
        />
      ) : null}
    </section>
  );
}
