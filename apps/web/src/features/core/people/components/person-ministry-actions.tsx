import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import {
  RowActions,
  RowActionsMenu,
  RowViewAction,
} from '@/components/row-actions';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { ChangeMinistryAccessDialog } from '@/features/core/people/components/change-ministry-access-dialog';
import { EditRolesDialog } from '@/features/core/people/components/edit-roles-dialog';
import type { MinistryCardAction } from '@/features/core/people/components/ministry-card.types';
import type { PersonMinistryProps } from '@/features/core/people/components/person-ministries-tab.types';
import { RemoveFromMinistryDialog } from '@/features/core/people/components/remove-from-ministry-dialog';

/**
 * A Ministry row's actions (DESIGN.md, row actions): the eye opens that Ministry's Membros, the ⋯ menu holds the
 * changes the server's hints allow, Remover last, each opening this page's own dialog.
 */
export function PersonMinistryActions({ person, card }: PersonMinistryProps) {
  // The action stays after a close, so its dialog can animate out.
  const [action, setAction] = useState<MinistryCardAction | null>(null);
  const [open, setOpen] = useState(false);
  const allowed: MinistryCardAction[] = [
    ...(card.canEditRoles ? (['roles'] as const) : []),
    ...(card.canChangeMinistryAccess ? (['level'] as const) : []),
    ...(card.canEndMembership ? (['remove'] as const) : []),
  ];
  const itemLabel = (item: MinistryCardAction) =>
    item === 'roles'
      ? m.people_edit_roles()
      : item === 'remove'
        ? m.ministry_members_remove()
        : card.ministryAccessLevel === 'volunteer'
          ? m.people_make_leader()
          : m.people_make_volunteer();
  const dialog = { memberId: person.id, personName: person.name, card };
  const isSelf = person.churchAccess?.isSelf ?? false;
  const dialogFor = (which: MinistryCardAction) => ({
    open: open && action === which,
    onOpenChange: (next: boolean) => {
      if (!next) setOpen(false);
    },
  });

  return (
    <RowActions>
      <RowViewAction
        label={m.person_ministry_view_label({ ministry: card.ministryName })}
        render={
          <Link
            to="/app/ministries/$ministryId/members"
            params={{ ministryId: card.ministryId }}
          />
        }
      />
      {allowed.length > 0 ? (
        <RowActionsMenu
          label={m.person_ministry_actions_label({
            name: person.name,
            ministry: card.ministryName,
          })}
          className="min-w-48"
        >
          {allowed.map((item) => (
            <DropdownMenuItem
              key={item}
              className="min-h-11 md:min-h-0"
              variant={item === 'remove' ? 'destructive' : 'default'}
              onClick={() => {
                setAction(item);
                setOpen(true);
              }}
            >
              {itemLabel(item)}
            </DropdownMenuItem>
          ))}
        </RowActionsMenu>
      ) : null}
      {action ? (
        <>
          <EditRolesDialog {...dialog} {...dialogFor('roles')} />
          <ChangeMinistryAccessDialog
            {...dialog}
            isSelf={isSelf}
            {...dialogFor('level')}
          />
          <RemoveFromMinistryDialog
            {...dialog}
            isSelf={isSelf}
            {...dialogFor('remove')}
          />
        </>
      ) : null}
    </RowActions>
  );
}
