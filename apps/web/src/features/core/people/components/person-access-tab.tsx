import { m } from '@church/i18n/messages';
import { ChurchAccessControl } from '@/features/core/people/components/church-access-control';
import type { MemberDetailProps } from '@/features/core/people/components/member-detail-page.types';
import type { GetPerson200ChurchAccess } from '@/infrastructure/api/churchAPI.schemas';

/**
 * Acesso e configurações: one panel, one section per per-person setting, divided by rules. Church access is the
 * first; a later setting adds its own section here. Nobody can change the Owner's, so it has no action.
 */
export function PersonAccessTab({ person }: MemberDetailProps) {
  const access = person.churchAccess;
  if (!access) return null;
  const { role, help } = describeAccess(access);
  return (
    <div className="surface-panel workspace-panel-lg divide-y divide-border">
      <section
        aria-labelledby="person-church-access"
        className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 md:flex-row md:items-start md:justify-between md:gap-8"
      >
        <div className="min-w-0 max-w-[60ch] space-y-1">
          <h2 id="person-church-access" className="workspace-section-title">
            {m.people_church_access()}
          </h2>
          <p className="font-medium text-sm">{role}</p>
          <p className="text-muted-foreground text-sm">{help}</p>
        </div>
        {person.canChangeChurchAccess && !access.isOwner ? (
          <div className="shrink-0">
            <ChurchAccessControl person={person} churchAccess={access} />
          </div>
        ) : null}
      </section>
    </div>
  );
}

function describeAccess({
  accessLevel,
  isOwner,
  isSelf,
}: GetPerson200ChurchAccess) {
  if (isOwner) {
    return {
      role: m.people_church_access_owner(),
      help: isSelf
        ? m.person_access_help_owner_self()
        : m.person_access_help_owner(),
    };
  }
  return accessLevel === 'admin'
    ? {
        role: m.people_church_access_admin(),
        help: m.person_access_help_admin(),
      }
    : {
        role: m.people_church_access_member(),
        help: m.person_access_help_member(),
      };
}
