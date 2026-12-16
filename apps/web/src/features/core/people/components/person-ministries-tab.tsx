import { m } from '@church/i18n/messages';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { AddToMinistryDialog } from '@/features/core/people/components/add-to-ministry-dialog';
import type { MemberDetailProps } from '@/features/core/people/components/member-detail-page.types';
import type { PersonMinistryProps } from '@/features/core/people/components/person-ministries-tab.types';
import { PersonMinistryActions } from '@/features/core/people/components/person-ministry-actions';
import { RoleBadges } from '@/shared/ministry-membership/role-badges';

function levelLabel({ card }: Pick<PersonMinistryProps, 'card'>): string {
  return card.ministryAccessLevel === 'leader'
    ? m.ministry_access_level_leader()
    : m.ministry_access_level_volunteer();
}

function ministryColumns(): DataTableColumn[] {
  return [
    {
      id: 'name',
      name: m.person_ministries_column_ministry(),
      isRowHeader: true,
    },
    { id: 'level', name: m.person_ministries_column_level() },
    { id: 'roles', name: m.ministry_members_column_roles() },
    { id: 'actions', name: m.people_column_actions() },
  ];
}

/** A phone card: the facts as plain text, the eye and ⋯ at its top right. */
function MinistryMobileCard({ person, card }: PersonMinistryProps) {
  return (
    <div className="surface-subtle workspace-panel flex items-start gap-2">
      <div className="min-w-0 flex-1 space-y-2">
        <p className="font-semibold text-base">{card.ministryName}</p>
        <p className="text-muted-foreground text-sm">{levelLabel({ card })}</p>
        <RoleBadges roles={card.roles} empty={m.people_detail_no_roles()} />
      </div>
      <PersonMinistryActions person={person} card={card} />
    </div>
  );
}

/** The Ministérios tab: the one add action above a table with a line per Ministry. */
export function PersonMinistriesTab({ person }: MemberDetailProps) {
  const canAdd =
    !person.volunteersInAnotherChurch && person.addableMinistries.length > 0;
  const note = person.volunteersInAnotherChurch
    ? m.people_add_to_ministry_elsewhere()
    : person.addableMinistries.length === 0 && person.ministries.length > 0
      ? m.people_add_to_ministry_in_all()
      : null;
  return (
    <section aria-labelledby="person-ministries" className="space-y-4">
      <h2 id="person-ministries" className="sr-only">
        {m.people_detail_ministries()}
      </h2>
      {note || canAdd ? (
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-3">
          {note ? (
            <p className="text-muted-foreground text-sm">{note}</p>
          ) : null}
          {/* In the body, never in the intro panel (house page standard). */}
          {canAdd ? (
            <div className="ms-auto">
              <AddToMinistryDialog
                memberId={person.id}
                personName={person.name}
                ministries={person.addableMinistries}
              />
            </div>
          ) : null}
        </div>
      ) : null}
      {person.ministries.length === 0 ? (
        <p className="text-muted-foreground" role="status">
          {m.people_detail_no_ministries()}
        </p>
      ) : (
        <Card className="surface-panel">
          <CardContent>
            <DataTable
              aria-label={m.person_ministries_list_label({
                name: person.name,
              })}
              columns={ministryColumns()}
              items={person.ministries}
              rowId={({ item }) => item.membershipId}
              mobileListTestId="person-ministries-mobile-list"
              renderCell={({ item, column }) => {
                if (column.id === 'name')
                  return (
                    <span className="truncate font-medium">
                      {item.ministryName}
                    </span>
                  );
                if (column.id === 'level')
                  return (
                    <span className="whitespace-nowrap text-sm">
                      {levelLabel({ card: item })}
                    </span>
                  );
                if (column.id === 'roles')
                  return (
                    <RoleBadges
                      roles={item.roles}
                      empty={m.people_detail_no_roles()}
                      oneLine
                    />
                  );
                if (column.id === 'actions')
                  return <PersonMinistryActions person={person} card={item} />;
                return null;
              }}
              renderMobileCard={({ item }) => (
                <MinistryMobileCard person={person} card={item} />
              )}
            />
          </CardContent>
        </Card>
      )}
    </section>
  );
}
