import { m } from '@church/i18n/messages';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChangeMinistryAccessDialog } from '@/features/people/components/change-ministry-access-dialog';
import { EditRolesDialog } from '@/features/people/components/edit-roles-dialog';
import type {
  MinistryCardAction,
  MinistryCardProps,
} from '@/features/people/components/ministry-card.types';
import { RemoveFromMinistryDialog } from '@/features/people/components/remove-from-ministry-dialog';

/** One active Ministry Membership of the scoped member detail; actions follow the server's hints. */
export function MinistryCard({
  card,
  memberId,
  personName,
  isSelf,
}: MinistryCardProps) {
  const [action, setAction] = useState<MinistryCardAction | null>(null);
  const names = { name: personName, ministry: card.ministryName };
  const promoting = card.ministryAccessLevel === 'volunteer';
  const dialog = { memberId, personName, card };
  const openFor = (which: MinistryCardAction) => ({
    open: action === which,
    onOpenChange: (next: boolean) => setAction(next ? which : null),
  });
  return (
    <li className="surface-panel space-y-2 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-medium">{card.ministryName}</h3>
        <Badge variant="outline">
          {card.ministryAccessLevel === 'leader'
            ? m.ministry_access_level_leader()
            : m.ministry_access_level_volunteer()}
        </Badge>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">
          {m.people_detail_roles()}:
        </span>
        {card.roles.length === 0 ? (
          <span className="text-muted-foreground">
            {m.people_detail_no_roles()}
          </span>
        ) : (
          card.roles.map((role) => (
            <Badge key={role.id} variant="secondary">
              {role.name}
              {role.archived ? ` · ${m.people_role_archived()}` : ''}
            </Badge>
          ))
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {card.canEditRoles ? (
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label={m.people_edit_roles_label(names)}
              onClick={() => setAction('roles')}
            >
              {m.people_edit_roles()}
            </Button>
            <EditRolesDialog {...dialog} {...openFor('roles')} />
          </>
        ) : null}
        {card.canChangeMinistryAccess ? (
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label={
                promoting
                  ? m.people_make_leader_label(names)
                  : m.people_make_volunteer_label(names)
              }
              onClick={() => setAction('level')}
            >
              {promoting ? m.people_make_leader() : m.people_make_volunteer()}
            </Button>
            <ChangeMinistryAccessDialog
              {...dialog}
              isSelf={isSelf}
              {...openFor('level')}
            />
          </>
        ) : null}
        {card.canEndMembership ? (
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label={m.people_remove_from_ministry_label(names)}
              onClick={() => setAction('remove')}
            >
              {m.people_remove_from_ministry({ ministry: card.ministryName })}
            </Button>
            <RemoveFromMinistryDialog
              {...dialog}
              isSelf={isSelf}
              {...openFor('remove')}
            />
          </>
        ) : null}
      </div>
    </li>
  );
}
