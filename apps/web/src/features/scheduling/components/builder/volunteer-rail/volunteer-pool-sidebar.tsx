import { m } from '@church/i18n/messages';
import {
  SearchIcon,
  SlidersHorizontalIcon,
  UsersRoundIcon,
  XIcon,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useVolunteerPool } from '../../../hooks/use-volunteer-pool';
import {
  type GroupMode,
  partitionVolunteersByFocus,
  toGroupMode,
} from '../../../utils/builder/volunteer-pool-groups';
import { VolunteerPoolList } from './volunteer-pool-list';
import type { VolunteerPoolSidebarProps } from './volunteer-pool-sidebar.types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useFormControlSize } from '@/components/ui/form-control-size';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';

export function VolunteerPoolSidebar({
  volunteers,
  assignments,
  roles,
  selectedVolunteerId,
  onSelectVolunteer,
  focusedVolunteerIds,
  focusLabel,
  idealVolunteerId,
  assignableVolunteerFits,
  onAssignFocusedVolunteer,
  onClearFocus,
  coverHeading,
}: VolunteerPoolSidebarProps) {
  const isTouch = useFormControlSize() === 'touch';
  // The base-ui ScrollArea Viewport is the actual scroller; the list windows
  // itself against it. A state-backed callback ref (not a plain ref) is what
  // hands the element over: base-ui attaches the viewport a commit after the
  // list's virtualizer first runs, so a plain ref would still read null there —
  // the state update re-renders once the node exists and the virtualizer picks
  // it up deterministically.
  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(
    null,
  );
  const [groupMode, setGroupMode] = useState<GroupMode>('all');
  // Any listed person the leader may pick for the focused shift — the leader is
  // free to overrule the recommendation, so this reaches past the ranked
  // candidates to everyone this shift could take, each with what that pick
  // would cost.
  const assignableFits =
    assignableVolunteerFits && onAssignFocusedVolunteer
      ? assignableVolunteerFits
      : null;
  const {
    nameFilter,
    roleFilter,
    setNameFilter,
    setRoleFilter,
    sortedFilteredVolunteers,
  } = useVolunteerPool({ volunteers, assignments });
  const focusPartition = useMemo(
    () =>
      focusedVolunteerIds
        ? partitionVolunteersByFocus({
            volunteers: sortedFilteredVolunteers,
            focusedVolunteerIds,
          })
        : null,
    [focusedVolunteerIds, sortedFilteredVolunteers],
  );
  const isGrouped = groupMode !== 'all';
  const hasPoolFilter = nameFilter.trim() !== '' || roleFilter !== 'all';

  return (
    <aside
      className={cn(
        'builder-rail surface-panel flex h-full w-full flex-col gap-3 p-4',
        coverHeading &&
          'builder-rail-covering xl:sticky xl:top-4 xl:self-start',
      )}
      data-testid="volunteer-pool"
    >
      {coverHeading ?? (
        <div className="flex items-center gap-2">
          <UsersRoundIcon className="size-4 text-primary" />
          <h2 className="font-semibold text-sm">
            {m.builder_ui_volunteer_list()}
          </h2>
          <Badge variant="secondary" className="ml-auto">
            {sortedFilteredVolunteers.length}
          </Badge>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  size={isTouch ? 'icon-touch' : 'icon-sm'}
                  variant={
                    isGrouped || roleFilter !== 'all' ? 'secondary' : 'ghost'
                  }
                  aria-label={m.builder_ui_filter_group()}
                />
              }
            >
              <SlidersHorizontalIcon className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuGroup>
                <DropdownMenuLabel>
                  {m.builder_ui_group_volunteers()}
                </DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={groupMode}
                  onValueChange={(value) => {
                    const mode = toGroupMode({ value });
                    if (mode) setGroupMode(mode);
                  }}
                >
                  <DropdownMenuRadioItem value="all">
                    {m.builder_ui_show_all()}
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="status">
                    {m.builder_ui_by_status()}
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="role">
                    {m.builder_ui_by_role()}
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>
                  {m.builder_ui_filter_role()}
                </DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={roleFilter}
                  onValueChange={(value) => setRoleFilter(value)}
                >
                  <DropdownMenuRadioItem value="all">
                    {m.builder_ui_all_roles()}
                  </DropdownMenuRadioItem>
                  {roles.map((role) => (
                    <DropdownMenuRadioItem key={role.id} value={role.name}>
                      {role.name}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
      {focusLabel && !coverHeading ? (
        <div className="flex items-center justify-between gap-2">
          <p className="text-muted-foreground text-xs">{focusLabel}</p>
          {onClearFocus ? (
            <Button
              type="button"
              size={isTouch ? 'touch' : 'sm'}
              variant="ghost"
              onClick={onClearFocus}
            >
              {m.builder_ui_all_volunteers()}
            </Button>
          ) : null}
        </div>
      ) : null}
      {roleFilter !== 'all' ? (
        // The role filter lives inside the sliders menu, so without this the
        // only cue a filter is on is the shorter list — which reads as "nobody
        // else qualifies". A removable chip makes the filter, and its scope,
        // explicit.
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-muted-foreground text-xs">
            {m.builder_ui_filtered_role()}
          </span>
          <Badge
            variant="secondary"
            className="gap-1 py-0.5 pr-1 pl-2"
            data-testid="volunteer-role-filter-chip"
          >
            {roleFilter}
            <button
              type="button"
              onClick={() => setRoleFilter('all')}
              aria-label={m.builder_ui_clear_role({ role: roleFilter })}
              className={cn(
                'builder-rail-icon-button flex items-center justify-center rounded-full',
                isTouch ? 'size-11' : 'p-0.5',
              )}
            >
              <XIcon className="size-3" />
            </button>
          </Badge>
        </div>
      ) : null}
      <p
        className={cn(
          'text-muted-foreground text-xs',
          coverHeading && 'sr-only',
        )}
      >
        {focusPartition
          ? m.builder_ui_pool_focused_help()
          : m.builder_ui_pool_help()}{' '}
        {/* Dragging is pointer-only (no KeyboardSensor is registered), so the
            keyboard paths have to be stated rather than discovered — the grip
            used to claim them by announcing dnd-kit's default instructions. */}
        <span className="sr-only">{m.builder_ui_keyboard_help()}</span>
      </p>

      <div className="relative">
        <SearchIcon className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={nameFilter}
          onChange={(event) => setNameFilter(event.target.value)}
          placeholder={m.builder_ui_search_name()}
          aria-label={m.builder_ui_search_volunteers_name()}
          className={cn('pl-8', isTouch ? 'text-sm' : 'h-8 text-xs')}
        />
      </div>

      <ScrollArea
        className="builder-rail-list h-80"
        viewportRef={setScrollElement}
      >
        {sortedFilteredVolunteers.length === 0 ? (
          // "No volunteers match" read the same whether the leader had
          // filtered everyone out or the cycle simply has nobody eligible —
          // the first is one click from recovery, the second is not a filter
          // problem at all.
          <div
            className="flex flex-col items-start gap-2 px-1 py-4 pr-2"
            data-testid="volunteer-pool-empty"
          >
            {hasPoolFilter ? (
              <>
                <p className="text-muted-foreground text-xs">
                  {nameFilter.trim()
                    ? m.builder_ui_no_match_name({ name: nameFilter.trim() })
                    : m.builder_ui_no_qualified({ role: roleFilter })}
                </p>
                <Button
                  type="button"
                  size={isTouch ? 'touch' : 'sm'}
                  variant="outline"
                  onClick={() => {
                    setNameFilter('');
                    setRoleFilter('all');
                  }}
                >
                  {m.builder_ui_clear_filters()}
                </Button>
              </>
            ) : (
              <p className="text-muted-foreground text-xs">
                {m.builder_ui_pool_empty()}
              </p>
            )}
          </div>
        ) : (
          <VolunteerPoolList
            groupMode={groupMode}
            focusedVolunteers={focusPartition?.focused ?? null}
            otherVolunteers={focusPartition ? [] : sortedFilteredVolunteers}
            selectedVolunteerId={selectedVolunteerId}
            idealVolunteerId={idealVolunteerId}
            onSelectVolunteer={onSelectVolunteer}
            assignableVolunteerFits={assignableFits}
            onAssignVolunteer={onAssignFocusedVolunteer}
            scrollElement={scrollElement}
          />
        )}
      </ScrollArea>
    </aside>
  );
}
