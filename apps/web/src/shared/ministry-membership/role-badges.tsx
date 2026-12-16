import { m } from '@church/i18n/messages';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface RoleBadgesProps {
  roles: { id: string; name: string; archived: boolean }[];
  /** Said when the person holds no Role. */
  empty: string;
  /** Desktop row: the first Roles, then "+N" for the rest, on one line. */
  oneLine?: boolean;
}

const ONE_LINE_ROLES = 2;

function roleLabel(role: RoleBadgesProps['roles'][number]) {
  return role.archived
    ? `${role.name} · ${m.people_role_archived()}`
    : role.name;
}

/** A person's Roles in one Ministry as badges, archived ones muted and named so. */
export function RoleBadges({ roles, empty, oneLine = false }: RoleBadgesProps) {
  if (roles.length === 0) {
    return <span className="text-muted-foreground text-sm">{empty}</span>;
  }
  const shown = oneLine ? roles.slice(0, ONE_LINE_ROLES) : roles;
  const rest = roles.slice(shown.length);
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
