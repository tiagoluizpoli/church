import { m } from '@church/i18n/messages';
import {
  ChurchAccessControl,
  LAST_ADMIN_NOTE_ID,
} from '@/features/core/people/components/church-access-control';
import type { MemberDetailProps } from '@/features/core/people/components/member-detail-page.types';

/**
 * Acesso e configurações: one panel, one section per per-person setting, divided by rules. Church access is the
 * first; a later setting adds its own section here.
 */
export function PersonAccessTab({ person }: MemberDetailProps) {
  const access = person.churchAccess;
  if (!access) return null;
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
          <p className="font-medium text-sm">
            {access.accessLevel === 'admin'
              ? m.people_church_access_admin()
              : m.people_church_access_member()}
          </p>
          <p className="text-muted-foreground text-sm">
            {access.accessLevel === 'admin'
              ? m.person_access_help_admin()
              : m.person_access_help_member()}
          </p>
          {access.isLastAdmin ? (
            <p
              id={LAST_ADMIN_NOTE_ID}
              className="text-muted-foreground text-sm"
            >
              {m.people_last_admin_note()}
            </p>
          ) : null}
        </div>
        {person.canChangeChurchAccess ? (
          <div className="shrink-0">
            <ChurchAccessControl person={person} churchAccess={access} />
          </div>
        ) : null}
      </section>
    </div>
  );
}
