import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { isAxiosError } from 'axios';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { WorkspacePage } from '@/components/workspace-page';
import { AddToMinistryDialog } from '@/features/people/components/add-to-ministry-dialog';
import { ChurchAccessControl } from '@/features/people/components/church-access-control';
import type {
  MemberDetailPageProps,
  MemberDetailProps,
} from '@/features/people/components/member-detail-page.types';
import { MinistryCard } from '@/features/people/components/ministry-card';
import { PersonPageGrid } from '@/features/people/components/person-page-options/option-grid';
import { PersonPageRail } from '@/features/people/components/person-page-options/option-rail';
import { PersonPageTabs } from '@/features/people/components/person-page-options/option-tabs';
import { usePerson } from '@/features/people/people-queries';

/** The scoped member detail; Church access renders only when the server sent it. */
export function MemberDetail({ person }: MemberDetailProps) {
  // P13 prototype only: `?layout=rail|tabs|grid` shows a layout option.
  const layout = new URLSearchParams(window.location.search).get('layout');
  if (layout === 'rail') return <PersonPageRail person={person} />;
  if (layout === 'tabs') return <PersonPageTabs person={person} />;
  if (layout === 'grid') return <PersonPageGrid person={person} />;
  const { churchAccess } = person;
  return (
    <WorkspacePage className="space-y-6">
      <header className="space-y-1">
        <h1 className="font-semibold text-3xl tracking-[-0.02em]">
          {person.name}
        </h1>
        <p className="break-all text-muted-foreground">{person.email}</p>
      </header>
      {churchAccess ? (
        <section aria-labelledby="people-church-access" className="space-y-2">
          <h2 id="people-church-access" className="font-medium text-lg">
            {m.people_church_access()}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">
              {churchAccess.accessLevel === 'admin'
                ? m.people_church_access_admin()
                : m.people_church_access_member()}
            </Badge>
            {churchAccess.isLastAdmin ? (
              <span className="text-muted-foreground text-sm">
                {m.people_last_admin_note()}
              </span>
            ) : null}
            {person.canChangeChurchAccess ? (
              <ChurchAccessControl
                person={person}
                churchAccess={churchAccess}
              />
            ) : null}
          </div>
        </section>
      ) : null}
      <section aria-labelledby="people-ministries" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="people-ministries" className="font-medium text-lg">
            {m.people_detail_ministries()}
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
        {person.ministries.length === 0 ? (
          <p className="text-muted-foreground" role="status">
            {m.people_detail_no_ministries()}
          </p>
        ) : (
          <ul className="grid gap-3">
            {person.ministries.map((card) => (
              <MinistryCard
                key={card.membershipId}
                card={card}
                memberId={person.id}
                personName={person.name}
                isSelf={churchAccess?.isSelf ?? false}
              />
            ))}
          </ul>
        )}
      </section>
    </WorkspacePage>
  );
}

/** Loads one member; a missing or out-of-scope id and a refusal replace the whole page. */
export function MemberDetailPage({ memberId }: MemberDetailPageProps) {
  const query = usePerson({ memberId });

  if (query.isLoading) {
    return (
      <Pending className="space-y-3" label={m.person_loading()}>
        <Skeleton className="h-10 w-full max-w-64" />
        <Skeleton className="h-8 w-full max-w-96" />
      </Pending>
    );
  }
  if (query.isError) {
    const status = isAxiosError(query.error)
      ? query.error.response?.status
      : undefined;
    if (status === 403 || status === 404) {
      return (
        <div className="space-y-3" role="status">
          <p className="text-muted-foreground">
            {status === 403 ? m.shell_no_access() : m.people_detail_not_found()}
          </p>
          <Link
            to="/app/people"
            className="text-sm underline underline-offset-2"
          >
            {m.people_detail_back()}
          </Link>
        </div>
      );
    }
    return (
      <Alert variant="destructive">
        <AlertDescription className="flex items-center gap-3">
          <span>{m.people_detail_load_failed()}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => query.refetch()}
          >
            {m.invitations_retry()}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  return query.data ? <MemberDetail person={query.data} /> : null;
}
