import { m } from '@church/i18n/messages';
import { Link, Outlet } from '@tanstack/react-router';
import { isAxiosError } from 'axios';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import type {
  MemberDetailPageProps,
  MemberDetailProps,
} from '@/features/core/people/components/member-detail-page.types';
import { PersonFacts } from '@/features/core/people/components/person-facts';
import { PersonTabs } from '@/features/core/people/components/person-tabs';
import { usePerson } from '@/features/core/people/people-queries';
import { DocumentTitle } from '@/shared/hooks/use-document-title';

/** The scoped member detail: the intro panel, then the routed tabs; Church access shows only when the server sent it. */
export function MemberDetail({ person }: MemberDetailProps) {
  return (
    <WorkspacePage>
      <WorkspaceIntroPanel
        title={person.name}
        description={<span className="break-all">{person.email}</span>}
        aside={<PersonFacts person={person} />}
      />
      <PersonTabs person={person} />
      <Outlet />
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
          <DocumentTitle
            name={
              status === 403
                ? m.shell_no_access_title()
                : m.shell_not_found_title()
            }
            rank="state"
          />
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
