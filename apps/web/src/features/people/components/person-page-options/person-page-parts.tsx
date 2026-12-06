import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { Eye, MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import type { MinistryRowProps, PersonProps } from './person-page-parts.types';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { WorkspaceIntroPanel } from '@/components/workspace-page';
import { AddToMinistryDialog } from '@/features/people/components/add-to-ministry-dialog';
import { ChangeMinistryAccessDialog } from '@/features/people/components/change-ministry-access-dialog';
import { ChurchAccessControl } from '@/features/people/components/church-access-control';
import { EditRolesDialog } from '@/features/people/components/edit-roles-dialog';
import type { MinistryCardAction } from '@/features/people/components/ministry-card.types';
import { RemoveFromMinistryDialog } from '@/features/people/components/remove-from-ministry-dialog';
import { cn } from '@/lib/utils';
import './person-page-options.css';

const ICON_BUTTON = 'max-md:size-11';
const ONE_LINE_ROLES = 3;

type MembershipCard = PersonProps['person']['ministries'][number];

export function levelLabel(card: MembershipCard): string {
  return card.ministryAccessLevel === 'leader'
    ? m.ministry_access_level_leader()
    : m.ministry_access_level_volunteer();
}

function roleLabel(role: MembershipCard['roles'][number]): string {
  return role.archived
    ? `${role.name} · ${m.people_role_archived()}`
    : role.name;
}

/** Name, email and three facts; never an action (house page standard). */
export function PersonIntro({ person }: PersonProps) {
  const leads = person.ministries.filter(
    (card) => card.ministryAccessLevel === 'leader',
  );
  const access = person.churchAccess;
  return (
    <WorkspaceIntroPanel title={person.name} description={person.email}>
      <dl className="person-facts">
        <div>
          <dt>{m.people_p13_fact_ministries()}</dt>
          <dd>{person.ministries.length}</dd>
        </div>
        <div>
          <dt>{m.people_p13_fact_leads()}</dt>
          <dd>
            {leads.length === 0
              ? m.people_p13_fact_leads_none()
              : leads.map((card) => card.ministryName).join(', ')}
          </dd>
        </div>
        {access ? (
          <div>
            <dt>{m.people_p13_fact_access()}</dt>
            <dd>
              {access.accessLevel === 'admin'
                ? m.people_church_access_admin()
                : m.people_church_access_member()}
            </dd>
          </div>
        ) : null}
      </dl>
    </WorkspaceIntroPanel>
  );
}

export function MinistryRoles({
  card,
  oneLine = false,
}: MinistryRowProps & { oneLine?: boolean }) {
  if (card.roles.length === 0) {
    return (
      <span className="text-muted-foreground text-sm">
        {m.people_detail_no_roles()}
      </span>
    );
  }
  const shown = oneLine ? card.roles.slice(0, ONE_LINE_ROLES) : card.roles;
  const rest = card.roles.slice(shown.length);
  return (
    <span
      className={
        oneLine ? 'flex min-w-0 items-center gap-1.5' : 'flex flex-wrap gap-1.5'
      }
    >
      {shown.map((role) => (
        <Badge
          key={role.id}
          variant="outline"
          className={cn(
            oneLine && 'min-w-0 truncate',
            role.archived && 'text-muted-foreground',
          )}
        >
          {roleLabel(role)}
        </Badge>
      ))}
      {rest.length > 0 ? (
        <Badge variant="secondary" className="shrink-0">
          <span aria-hidden="true">
            {m.ministry_members_more_roles({ count: rest.length })}
          </span>
          <span className="sr-only">{rest.map(roleLabel).join(', ')}</span>
        </Badge>
      ) : null}
    </span>
  );
}

export function LevelBadge({ card }: MinistryRowProps) {
  return (
    <Badge
      variant={card.ministryAccessLevel === 'leader' ? 'secondary' : 'outline'}
      className={cn(
        'whitespace-nowrap',
        card.ministryAccessLevel === 'leader' && 'person-leader-badge',
      )}
    >
      {levelLabel(card)}
    </Badge>
  );
}

/** The eye opens the Ministry; the ⋯ menu holds the server-allowed changes, Remover last. */
export function MinistryRowActions({
  person,
  card,
  view = true,
}: MinistryRowProps & PersonProps & { view?: boolean }) {
  const [opened, setOpened] = useState<MinistryCardAction | null>(null);
  const isSelf = person.churchAccess?.isSelf ?? false;
  const allowed: MinistryCardAction[] = [
    ...(card.canEditRoles ? (['roles'] as const) : []),
    ...(card.canChangeMinistryAccess ? (['level'] as const) : []),
    ...(card.canEndMembership ? (['remove'] as const) : []),
  ];
  const itemLabel = (action: MinistryCardAction) =>
    action === 'roles'
      ? m.people_edit_roles()
      : action === 'remove'
        ? m.ministry_members_remove()
        : card.ministryAccessLevel === 'volunteer'
          ? m.people_make_leader()
          : m.people_make_volunteer();
  const dialog = {
    memberId: person.id,
    personName: person.name,
    card,
  };
  const openFor = (action: MinistryCardAction) => ({
    open: opened === action,
    onOpenChange: (next: boolean) => setOpened(next ? action : null),
  });
  return (
    <div className="flex items-center justify-end gap-1">
      {view ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <Link
                to="/app/ministries/$ministryId"
                params={{ ministryId: card.ministryId }}
                aria-label={m.people_p13_open_ministry_label({
                  ministry: card.ministryName,
                })}
                className={buttonVariants({
                  variant: 'ghost',
                  size: 'icon',
                  className: ICON_BUTTON,
                })}
              />
            }
          >
            <Eye aria-hidden="true" />
          </TooltipTrigger>
          <TooltipContent>{m.people_p13_open_ministry()}</TooltipContent>
        </Tooltip>
      ) : null}
      {allowed.length > 0 ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className={ICON_BUTTON}
                aria-label={m.people_p13_actions_label({
                  name: person.name,
                  ministry: card.ministryName,
                })}
              />
            }
          >
            <MoreHorizontal aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto min-w-48">
            {allowed.map((action) => (
              <DropdownMenuItem
                key={action}
                className="min-h-11 md:min-h-0"
                variant={action === 'remove' ? 'destructive' : 'default'}
                onClick={() => setOpened(action)}
              >
                {itemLabel(action)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      <EditRolesDialog {...dialog} {...openFor('roles')} />
      <ChangeMinistryAccessDialog
        {...dialog}
        isSelf={isSelf}
        {...openFor('level')}
      />
      <RemoveFromMinistryDialog
        {...dialog}
        isSelf={isSelf}
        {...openFor('remove')}
      />
    </div>
  );
}

/** Section title with the count and the one add action, plus the server's notes. */
export function MinistriesHeader({
  person,
  titleId,
  hideTitle = false,
}: PersonProps & { titleId: string; hideTitle?: boolean }) {
  return (
    <div className="space-y-2">
      <div
        className={cn(
          'flex flex-wrap items-center gap-2',
          hideTitle ? 'justify-end' : 'justify-between',
        )}
      >
        <h2
          id={titleId}
          className={cn(
            'workspace-section-title flex items-center gap-2',
            hideTitle && 'sr-only',
          )}
        >
          {m.people_detail_ministries()}
          <Badge variant="secondary">{person.ministries.length}</Badge>
        </h2>
        {person.volunteersInAnotherChurch ||
        person.addableMinistries.length === 0 ? null : (
          <AddToMinistryDialog
            memberId={person.id}
            personName={person.name}
            ministries={person.addableMinistries}
          />
        )}
      </div>
      {person.volunteersInAnotherChurch ? (
        <p className="text-muted-foreground text-sm">
          {m.people_add_to_ministry_elsewhere()}
        </p>
      ) : person.addableMinistries.length === 0 &&
        person.ministries.length > 0 ? (
        <p className="text-muted-foreground text-sm">
          {m.people_add_to_ministry_in_all()}
        </p>
      ) : null}
    </div>
  );
}

function ministryColumns(): DataTableColumn[] {
  return [
    { id: 'name', name: m.people_p13_column_ministry(), isRowHeader: true },
    { id: 'level', name: m.people_p13_column_level() },
    { id: 'roles', name: m.ministry_members_column_roles() },
    { id: 'actions', name: m.people_column_actions() },
  ];
}

/** One line per Ministry on desktop; a card per Ministry on a phone. */
export function MinistriesTable({ person }: PersonProps) {
  if (person.ministries.length === 0) {
    return (
      <p className="text-muted-foreground" role="status">
        {m.people_detail_no_ministries()}
      </p>
    );
  }
  return (
    <Card className="surface-panel">
      <CardContent>
        <DataTable
          aria-label={m.people_detail_ministries()}
          columns={ministryColumns()}
          items={person.ministries}
          rowId={({ item }) => item.membershipId}
          renderCell={({ item, column }) => {
            if (column.id === 'name')
              return <span className="font-medium">{item.ministryName}</span>;
            if (column.id === 'level') return <LevelBadge card={item} />;
            if (column.id === 'roles')
              return <MinistryRoles card={item} oneLine />;
            if (column.id === 'actions')
              return <MinistryRowActions person={person} card={item} />;
            return null;
          }}
          renderMobileCard={({ item }) => (
            <MinistryMobileCard person={person} card={item} />
          )}
        />
      </CardContent>
    </Card>
  );
}

export function MinistryMobileCard({
  person,
  card,
}: MinistryRowProps & PersonProps) {
  return (
    <div className="surface-subtle workspace-panel flex min-h-11 items-start gap-2">
      <Link
        to="/app/ministries/$ministryId"
        params={{ ministryId: card.ministryId }}
        className="min-w-0 flex-1 space-y-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-sm">{card.ministryName}</span>
          <LevelBadge card={card} />
        </span>
        <MinistryRoles card={card} />
      </Link>
      <MinistryRowActions person={person} card={card} view={false} />
    </div>
  );
}

/** Church access as a settings row: what it is, what it means, the one action last. */
export function ChurchAccessRow({ person }: PersonProps) {
  const access = person.churchAccess;
  if (!access) return null;
  return (
    <div className="person-setting-row">
      <div className="min-w-0 space-y-1">
        <p className="font-medium text-sm">{m.people_church_access()}</p>
        <p className="text-sm">
          {access.accessLevel === 'admin'
            ? m.people_church_access_admin()
            : m.people_church_access_member()}
        </p>
        <p className="text-muted-foreground text-sm">
          {access.accessLevel === 'admin'
            ? m.people_p13_access_help_admin()
            : m.people_p13_access_help_member()}
        </p>
        {access.isLastAdmin ? (
          <p className="text-muted-foreground text-sm">
            {m.people_last_admin_note()}
          </p>
        ) : null}
      </div>
      {person.canChangeChurchAccess ? (
        <div className="shrink-0">
          <ChurchAccessControl person={person} churchAccess={access} />
        </div>
      ) : null}
    </div>
  );
}

/** Prototype only: marks where future per-person settings land. */
export function FutureSettingsPlaceholder() {
  return (
    <div className="person-setting-row person-setting-placeholder">
      <div className="space-y-1">
        <p className="font-medium text-sm">{m.people_p13_settings_title()}</p>
        <p className="text-muted-foreground text-sm">
          {m.people_p13_settings_placeholder()}
        </p>
      </div>
    </div>
  );
}
