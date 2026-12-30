import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { Ban, Plus } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import './person-access.css';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { AccessRoleChip } from '@/features/core/people/components/access-role-chip';
import {
  accessRoleName,
  churchRoleAllows,
  isChurchRole,
  leaderAllows,
  volunteerAllows,
} from '@/features/core/people/components/access-roles';
import { ChangeMinistryAccessDialog } from '@/features/core/people/components/change-ministry-access-dialog';
import { GiveRoleDialog } from '@/features/core/people/components/give-role-dialog';
import type { MemberDetailProps } from '@/features/core/people/components/member-detail-page.types';
import { PendingOwnershipTransfer } from '@/features/core/people/components/pending-ownership-transfer';
import type {
  AccessDialog,
  AccessPlace,
  DatedRole,
  HeldRoleLine,
  PersonAccessPanelProps,
  RoleOptionsInput,
} from '@/features/core/people/components/person-access-tab.types';
import { RemoveFromMinistryDialog } from '@/features/core/people/components/remove-from-ministry-dialog';
import { TakeRoleDialog } from '@/features/core/people/components/take-role-dialog';
import { TransferOwnershipDialog } from '@/features/core/people/components/transfer-ownership-dialog';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { useModuleOff } from '@/shared/hooks/use-module-off';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { formatDayOf } from '@/shared/utils/church-time';
import { randomId } from '@/shared/utils/id';

const CHURCH_LINE = 'church';
/** Past the dialogs' 100ms exit, which gives focus back to the button that opened them. */
const FOCUS_SETTLE_MS = 200;
const HELP_LINK =
  'flex min-h-11 w-fit items-center underline underline-offset-2 md:inline md:whitespace-nowrap';

/** Acesso: the Access Roles the person holds, in the Church and in each Ministry. */
export function PersonAccessTab({ person }: MemberDetailProps) {
  const access = person.churchAccess;
  return access ? <PersonAccessPanel person={person} access={access} /> : null;
}

/** One line per role the table shows, in Dar perfil's words. */
function heldRoleLines({
  person,
  access,
  schedulingOff,
}: RoleOptionsInput): HeldRoleLine[] {
  const { roles } = access;
  const { ministries } = person;
  const lines = roles.flatMap(({ role }) => {
    const allows = churchRoleAllows({ role, roles });
    return allows ? [{ name: accessRoleName(role), allows }] : [];
  });
  if (roles.length === 0) {
    const allows = m.access_role_member_allows();
    lines.push({ name: m.access_role_member(), allows });
  }
  if (ministries.some((card) => card.ministryAccessLevel === 'leader')) {
    const allows = leaderAllows({ schedulingOff });
    lines.push({ name: m.ministry_access_level_leader(), allows });
  }
  if (ministries.length > 0) {
    const allows = volunteerAllows({ schedulingOff });
    lines.push({ name: m.ministry_access_level_volunteer(), allows });
  }
  return lines;
}

function PersonAccessPanel({ person, access }: PersonAccessPanelProps) {
  const { name, ministries } = person;
  const { canGiveRoles, isOwner, isSelf, roles, ownershipTransfer } = access;
  const { pending: transfer, start } = ownershipTransfer;
  const [dialog, setDialog] = useState<AccessDialog | null>(null);
  const [open, setOpen] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  /** The reader changed something here: the refresh may take the button they used. */
  const acted = useRef(false);
  const transferReasonId = useId();
  const { memberId: ownMemberId } = useCallerCapabilities();
  const schedulingOff = useModuleOff({ module: 'scheduling' });
  const { churchTimezone: timeZone } = useTimezone();

  const show = (next: AccessDialog) => {
    acted.current = true;
    setDialog(next);
    setOpen(true);
  };

  // A change can remove or turn off the button that had focus; keep the reader in the tab.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the person is read again
  useEffect(() => {
    if (!acted.current) return;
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
      <Badge variant="outline" className="access-chip text-muted-foreground">
        {m.access_role_member()}
      </Badge>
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
    const volunteer = m.ministry_access_level_volunteer();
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
        {/* A leader loses Líder first: this one ends their place in the Ministry. */}
        {!leads && card.canEndMembership ? (
          <AccessRoleChip
            label={volunteer}
            removal={{
              name: removalName(
                m.person_access_role_in({ role: volunteer, ministry }),
              ),
              isOwn: isSelf,
              onRemove: () => show({ kind: 'leave', card }),
            }}
          />
        ) : (
          <Badge
            variant="outline"
            className="access-chip text-muted-foreground"
          >
            {volunteer}
          </Badge>
        )}
        {/* Where they lead already there is no other role to give. */}
        {!leads && card.canChangeMinistryAccess ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="max-md:min-h-11"
            aria-label={m.person_access_make_leader_in({ ministry })}
            onClick={() => show({ kind: 'level', card })}
          >
            <Plus aria-hidden="true" />
            {m.people_make_leader()}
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
  /** The roles given on a known day. Membro and Voluntário were never given, so they have none. */
  const datedRoles = ({ card }: AccessPlace): DatedRole[] => {
    const given = card
      ? [{ name: m.ministry_access_level_leader(), since: card.leaderSince }]
      : roles.map(({ role, since }) => ({ name: accessRoleName(role), since }));
    return given.flatMap(({ name: role, since }) =>
      since
        ? [{ name: role, date: formatDayOf({ value: since, timeZone }) }]
        : [],
    );
  };
  /** A lone role needs no name beside its date; two in the Church do. */
  const namesDates = roles.length > 1;
  const sinceCell = (place: AccessPlace) => {
    const dated = datedRoles(place);
    if (dated.length === 0) {
      return <span className="text-muted-foreground">—</span>;
    }
    return (
      <span className="access-dates">
        {dated.map(({ name: role, date }) => (
          <span key={role}>
            {!place.card && namesDates ? (
              <span className="text-muted-foreground">{role} </span>
            ) : null}
            {date}
          </span>
        ))}
      </span>
    );
  };
  const sinceLine = (place: AccessPlace) => {
    const dated = datedRoles(place);
    return dated.length > 0 ? (
      <p className="access-dates text-muted-foreground text-sm">
        {dated.map(({ name: role, date }) => (
          <span key={role}>
            {!place.card && namesDates
              ? m.person_access_role_since({ role, date })
              : m.person_access_since({ date })}
          </span>
        ))}
      </p>
    ) : null;
  };
  const places: AccessPlace[] = [
    { id: CHURCH_LINE, name: m.person_access_church() },
    ...ministries.map((card) => ({
      id: card.ministryId,
      name: card.ministryName,
      card,
    })),
  ];
  const held = heldRoleLines({ person, access, schedulingOff });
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
      {(isOwner && !transfer) || canGiveRoles ? (
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-3">
          {isOwner && !transfer ? (
            <p className="max-w-[72ch] text-muted-foreground text-sm">
              {isSelf ? (
                <>
                  {m.person_access_help_owner_self()}{' '}
                  <Link to="/app/people" className={HELP_LINK}>
                    {m.person_access_open_people()}
                  </Link>
                </>
              ) : (
                m.person_access_help_owner()
              )}
            </p>
          ) : null}
          {canGiveRoles ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ms-auto min-h-11 md:min-h-0"
              onClick={() => show({ kind: 'give', opening: randomId() })}
            >
              <Plus aria-hidden="true" />
              {m.person_access_give()}
            </Button>
          ) : null}
        </div>
      ) : null}
      {transfer ? (
        <PendingOwnershipTransfer
          memberId={person.id}
          isReceiver={isSelf && !isOwner}
          transfer={transfer}
          onCancel={() => {
            acted.current = true;
          }}
        />
      ) : null}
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
              { id: 'since', name: m.person_access_column_since() },
            ]}
            className="access-table"
            items={places}
            rowId={({ item }) => item.id}
            mobileListTestId="person-access-mobile-list"
            renderCell={({ item, column }) =>
              column.id === 'place' ? (
                <span className="block truncate font-medium" title={item.name}>
                  {item.name}
                </span>
              ) : column.id === 'roles' ? (
                chips(item)
              ) : (
                sinceCell(item)
              )
            }
            renderMobileCard={({ item }) => (
              <div className="surface-subtle workspace-panel space-y-2">
                <p className="font-semibold text-base">{item.name}</p>
                {chips(item)}
                {sinceLine(item)}
              </div>
            )}
          />
          <div className="mt-4 max-w-[72ch] space-y-1 text-muted-foreground text-sm">
            {held.length > 0 ? (
              <ul className="space-y-1">
                {held.map(({ name: role, allows }) => (
                  <li key={role}>
                    <span className="font-medium text-foreground">{role}:</span>{' '}
                    {allows}
                  </li>
                ))}
              </ul>
            ) : null}
            <p>{m.person_access_note()}</p>
          </div>
        </CardContent>
      </Card>
      {start ? (
        <div className="surface-subtle workspace-panel flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-1 text-sm">
            <h3 className="font-medium">{m.person_transfer_line_title()}</h3>
            <p className="text-muted-foreground">
              {m.person_transfer_line({ name: name.split(' ')[0] ?? name })}
            </p>
            {start.canStart ? null : (
              <p
                id={transferReasonId}
                className="flex items-start gap-1 font-medium text-xs"
              >
                <Ban aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                <span>
                  {m.person_transfer_reason_pending()}{' '}
                  {/* On the receiver's tab it already stands above, with its cancel button. */}
                  {ownMemberId && !transfer ? (
                    <Link
                      to="/app/people/$memberId/access"
                      params={{ memberId: ownMemberId }}
                      className={HELP_LINK}
                    >
                      {m.person_transfer_open_pending()}
                    </Link>
                  ) : null}
                </span>
              </p>
            )}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11 max-md:w-full md:min-h-0"
            disabled={!start.canStart}
            aria-describedby={start.canStart ? undefined : transferReasonId}
            onClick={() =>
              show({
                kind: 'transfer',
                waitHours: start.waitHours,
                opening: randomId(),
              })
            }
          >
            {m.person_transfer_action()}
          </Button>
        </div>
      ) : null}
      {dialog?.kind === 'give' ? (
        <GiveRoleDialog
          key={dialog.opening}
          {...dialogProps}
          onLead={(card) => show({ kind: 'level', card })}
        />
      ) : null}
      {dialog?.kind === 'take' ? (
        <TakeRoleDialog {...dialogProps} role={dialog.role} />
      ) : null}
      {dialog?.kind === 'transfer' ? (
        <TransferOwnershipDialog
          key={dialog.opening}
          {...dialogProps}
          waitHours={dialog.waitHours}
        />
      ) : null}
      {dialog?.kind === 'leave' ? (
        <RemoveFromMinistryDialog
          memberId={person.id}
          personName={name}
          card={dialog.card}
          isSelf={isSelf}
          open={open}
          onOpenChange={setOpen}
        />
      ) : null}
      {dialog?.kind === 'level' ? (
        <ChangeMinistryAccessDialog
          memberId={person.id}
          personName={name}
          card={dialog.card}
          isSelf={isSelf}
          drop={isSelf ? { canTakeBack: canGiveRoles } : undefined}
          take={!isSelf}
          open={open}
          onOpenChange={setOpen}
        />
      ) : null}
    </section>
  );
}
