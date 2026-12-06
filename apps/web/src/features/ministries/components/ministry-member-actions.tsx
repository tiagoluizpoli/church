import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { Eye, MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import type {
  MinistryMemberActionsProps,
  OpenMembershipAction,
} from './ministry-member-actions.types';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Spinner } from '@/components/ui/spinner';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { ChangeMinistryAccessDialog } from '@/features/people/components/change-ministry-access-dialog';
import { EditRolesDialog } from '@/features/people/components/edit-roles-dialog';
import type { MinistryCardAction } from '@/features/people/components/ministry-card.types';
import { RemoveFromMinistryDialog } from '@/features/people/components/remove-from-ministry-dialog';
import { usePerson } from '@/features/people/people-queries';

const ICON_BUTTON = 'max-md:size-11';

/**
 * The row's actions, last and right-aligned (DESIGN.md, row actions): the eye
 * opens the person, the ⋯ menu changes their place in this Ministry without
 * leaving it. The menu asks the server what the caller may do only once it
 * opens, reading the person's detail as their page does, then opens the very
 * dialogs of that page.
 */
export function MinistryMemberActions({
  ministryId,
  member,
  view = true,
}: MinistryMemberActionsProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [opened, setOpened] = useState<OpenMembershipAction | null>(null);
  const person = usePerson({ memberId: member.id, enabled: menuOpen });
  const card = person.data?.ministries.find(
    (membership) => membership.ministryId === ministryId,
  );
  const allowed: MinistryCardAction[] = card
    ? [
        ...(card.canEditRoles ? (['roles'] as const) : []),
        ...(card.canChangeMinistryAccess ? (['level'] as const) : []),
        ...(card.canEndMembership ? (['remove'] as const) : []),
      ]
    : [];
  const itemLabel = (action: MinistryCardAction) =>
    action === 'roles'
      ? m.people_edit_roles()
      : action === 'remove'
        ? m.ministry_members_remove()
        : card?.ministryAccessLevel === 'volunteer'
          ? m.people_make_leader()
          : m.people_make_volunteer();
  // The membership stays after a close, so the dialog can animate out.
  const dialogFor = (action: MinistryCardAction) => ({
    open: opened?.open === true && opened.action === action,
    onOpenChange: (next: boolean) => {
      if (!next) setOpened((current) => current && { ...current, open: false });
    },
  });

  return (
    <div className="flex items-center justify-end gap-1">
      {view ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <Link
                to="/app/people/$memberId"
                params={{ memberId: member.id }}
                aria-label={m.people_view_label({ name: member.name })}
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
          <TooltipContent>{m.people_view()}</TooltipContent>
        </Tooltip>
      ) : null}
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className={ICON_BUTTON}
              aria-label={m.ministry_members_actions_label({
                name: member.name,
              })}
            />
          }
        >
          <MoreHorizontal aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto min-w-48">
          {person.isPending ? (
            <p
              role="status"
              className="flex items-center gap-2 px-2 py-1.5 text-muted-foreground text-sm"
            >
              <Spinner />
              {m.ministry_members_actions_loading()}
            </p>
          ) : person.isError ? (
            <>
              <p className="px-2 py-1.5 text-muted-foreground text-sm">
                {m.ministry_members_actions_failed()}
              </p>
              <DropdownMenuItem
                className="min-h-11 md:min-h-0"
                closeOnClick={false}
                onClick={() => person.refetch()}
              >
                {m.common_retry()}
              </DropdownMenuItem>
            </>
          ) : allowed.length === 0 ? (
            <p className="px-2 py-1.5 text-muted-foreground text-sm">
              {m.ministry_members_actions_none()}
            </p>
          ) : (
            allowed.map((action) => (
              <DropdownMenuItem
                key={action}
                className="min-h-11 md:min-h-0"
                variant={action === 'remove' ? 'destructive' : 'default'}
                onClick={() => {
                  if (card) setOpened({ action, card, open: true });
                }}
              >
                {itemLabel(action)}
              </DropdownMenuItem>
            ))
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {opened ? (
        <>
          <EditRolesDialog
            memberId={member.id}
            personName={member.name}
            card={opened.card}
            {...dialogFor('roles')}
          />
          <ChangeMinistryAccessDialog
            memberId={member.id}
            personName={member.name}
            card={opened.card}
            isSelf={member.isSelf}
            {...dialogFor('level')}
          />
          <RemoveFromMinistryDialog
            memberId={member.id}
            personName={member.name}
            card={opened.card}
            isSelf={member.isSelf}
            {...dialogFor('remove')}
          />
        </>
      ) : null}
    </div>
  );
}
