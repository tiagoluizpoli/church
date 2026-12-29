import { m } from '@church/i18n/messages';
import { TriangleAlertIcon, UnlinkIcon } from 'lucide-react';
import {
  cloneElement,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { AvailabilityStatus } from '../../../hooks/use-volunteer-pool';
import { answerStateRank } from '../../../utils/builder/cycle-builder-answer-state.utils';
import {
  candidates,
  recommendations,
} from '../../../utils/builder/cycle-builder-assignment-index.utils';
import type { SuggestedVolunteer } from '../../../utils/builder/cycle-builder-candidate.types';
import type {
  AssignmentPickerBodyProps,
  AssignmentPickerProps,
  ClosedPickerTriggerProps,
  DeduplicateSuggestionGroupsInput,
  GivenPickerRows,
  OpenPickerTriggerProps,
  PickerRows,
  RankedPickerRows,
  SuggestionGroups,
} from './assignment-picker.types';
import {
  BoardPickerIndexContext,
  PickerSlotContext,
} from './assignment-picker-index';
import { SuggestionList } from './suggestion-list';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useFormControlSize } from '@/components/ui/form-control-size';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import { MD_MEDIA_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';

export type { MoveTarget } from './assignment-picker.types';

function availabilityRank(status: AvailabilityStatus): number {
  if (status === 'partial' || status === 'no_response')
    return answerStateRank('unanswered');
  return answerStateRank(status);
}

const STATUS_STYLE: Record<AvailabilityStatus, string> = {
  available:
    'border border-green-600/30 bg-green-600/10 text-green-800 dark:text-green-400',
  unanswered: 'border border-muted bg-muted text-muted-foreground',
  // biome-ignore lint/style/useNamingConvention: API state uses snake_case
  not_asked: 'border border-muted bg-muted text-muted-foreground',
  partial:
    'builder-fit-unavailable border text-yellow-700 dark:text-yellow-300',
  unavailable: 'builder-fit-conflict border bg-destructive/10 text-destructive',
  // biome-ignore lint/style/useNamingConvention: AvailabilityStatus snake_case from domain/DB
  no_response: 'border border-muted bg-muted text-muted-foreground',
};

const statusLabels = (): Record<AvailabilityStatus, string> => ({
  available: m.builder_state_available(),
  partial: m.builder_ui_partial_availability(),
  unanswered: m.builder_state_unanswered(),
  // biome-ignore lint/style/useNamingConvention: API state uses snake_case
  not_asked: m.builder_state_not_asked(),
  unavailable: m.builder_state_unavailable(),
  // biome-ignore lint/style/useNamingConvention: AvailabilityStatus snake_case from domain/DB
  no_response: m.builder_ui_no_response(),
});

export function AssignmentPicker({
  open,
  trigger,
  title,
  volunteers,
  suggestions,
  rankFor,
  ...actions
}: AssignmentPickerProps) {
  const [search, setSearch] = useState('');
  const [moving, setMoving] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  // The board holds a picker per chip and per cell: each mounts its popover
  // only from the moment it opens until its closing animation ends.
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  // One id for the trigger, closed or open: the popover associates with it,
  // and focus can find it again after the popover unmounts.
  const triggerId = useId();
  const refocusTrigger = useRef(false);
  const popupRef = useRef<HTMLDivElement>(null);

  const isDesktop = useMediaQuery(MD_MEDIA_QUERY);

  const slot = useContext(PickerSlotContext);
  // Not on a phone: the keyboard would open over the drawer.
  useLayoutEffect(() => {
    if (!open || !isDesktop) return;
    const frame = requestAnimationFrame(() =>
      searchInputRef.current?.focus({ preventScroll: true }),
    );
    return () => cancelAnimationFrame(frame);
  }, [open, isDesktop]);

  // The trigger that had focus, or would have got it back, was replaced on unmount.
  useLayoutEffect(() => {
    if (mounted || !refocusTrigger.current) return;
    refocusTrigger.current = false;
    document.getElementById(triggerId)?.focus({ preventScroll: true });
  }, [mounted, triggerId]);

  if (!mounted) {
    const closedTrigger: ClosedPickerTriggerProps = {
      id: triggerId,
      'aria-haspopup': 'dialog',
      'aria-expanded': false,
      onClick: () => actions.onOpenChange(true),
    };
    return cloneElement(trigger, closedTrigger);
  }

  const body = (
    <AssignmentPickerBody
      {...actions}
      rows={rankFor ? { rankFor } : { volunteers, suggestions }}
      search={search}
      onSearchChange={setSearch}
      moving={moving}
      onMovingChange={setMoving}
      searchInputRef={searchInputRef}
    />
  );

  if (!isDesktop) {
    const openTrigger: OpenPickerTriggerProps = {
      id: triggerId,
      'aria-haspopup': 'dialog',
      'aria-expanded': open,
      onClick: () => actions.onOpenChange(true),
    };
    return (
      <>
        {cloneElement(trigger, openTrigger)}
        <ResponsiveFormSurface
          open={open}
          onOpenChange={actions.onOpenChange}
          title={title ?? m.builder_ui_search_volunteers()}
          description={slot}
          data-testid="assignment-picker"
        >
          {body}
        </ResponsiveFormSurface>
      </>
    );
  }

  return (
    <Popover
      open={open}
      triggerId={triggerId}
      onOpenChange={actions.onOpenChange}
      onOpenChangeComplete={(isOpen) => {
        if (isOpen) return;
        // Focus still in the popup would be lost with it, as on the trigger it replaces.
        const { activeElement } = document;
        refocusTrigger.current =
          activeElement?.id === triggerId ||
          Boolean(popupRef.current?.contains(activeElement));
        setMounted(false);
      }}
    >
      <PopoverTrigger id={triggerId} render={trigger} />
      <PopoverContent
        ref={popupRef}
        className="w-80 max-w-[calc(100vw-2rem)] p-3"
        data-testid="assignment-picker"
        initialFocus={false}
      >
        <PopoverHeader className="mb-3">
          <PopoverTitle>
            {title ?? m.builder_ui_search_volunteers()}
          </PopoverTitle>
          {slot ? <PopoverDescription>{slot}</PopoverDescription> : null}
        </PopoverHeader>
        {body}
      </PopoverContent>
    </Popover>
  );
}

/** The rows as given, or ranked for the board's shift×role: only an open picker runs this. */
function usePickerRows(rows: GivenPickerRows | RankedPickerRows): PickerRows {
  const index = useContext(BoardPickerIndexContext);
  const { volunteers, suggestions, rankFor } = rows;
  const shift = rankFor?.shift;
  const roleId = rankFor?.roleId;
  const withSuggestions = rankFor?.withSuggestions;
  return useMemo(() => {
    if (!shift || !roleId) return { volunteers: volunteers ?? [], suggestions };
    if (!index)
      throw new Error('A board picker ranks people inside the board.');
    return {
      volunteers: candidates({ shift, roleId, index }),
      suggestions: withSuggestions
        ? recommendations({ shift, roleId, index })
        : undefined,
    };
  }, [volunteers, suggestions, shift, roleId, withSuggestions, index]);
}

function AssignmentPickerBody({
  rows,
  search,
  onSearchChange: setSearch,
  moving,
  onMovingChange: setMoving,
  searchInputRef,
  onOpenChange,
  hasAssignment,
  onSelect,
  onSelectSuggestion,
  onRemove,
  moveTargets,
  onMove,
}: AssignmentPickerBodyProps) {
  const labels = statusLabels();
  const isTouch = useFormControlSize() === 'touch';
  const { volunteers, suggestions } = usePickerRows(rows);
  const displayedSuggestions = useMemo(
    () =>
      suggestions ? deduplicateSuggestionGroups({ suggestions }) : undefined,
    [suggestions],
  );
  const suggestedVolunteerIds = useMemo(
    () =>
      new Set(
        displayedSuggestions
          ? [
              ...displayedSuggestions.safe,
              ...displayedSuggestions.needsResponse,
            ].map((suggestion) => suggestion.id)
          : [],
      ),
    [displayedSuggestions],
  );
  const shouldExcludeSuggestedVolunteers = Boolean(
    displayedSuggestions && onSelectSuggestion,
  );
  const hasSelectableSuggestions = Boolean(
    onSelectSuggestion &&
      displayedSuggestions &&
      (displayedSuggestions.safe.length > 0 ||
        displayedSuggestions.needsResponse.length > 0),
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    // list-order: ranked from the board's own index while the picker is open; there is no query
    return volunteers
      .filter(
        (volunteer) =>
          volunteer.isQualified !== false &&
          (!shouldExcludeSuggestedVolunteers ||
            !suggestedVolunteerIds.has(volunteer.id)) &&
          (!q || volunteer.name.toLowerCase().includes(q)),
      )
      .sort(
        (a, b) =>
          availabilityRank(a.availabilityStatus) -
          availabilityRank(b.availabilityStatus),
      );
  }, [
    volunteers,
    search,
    shouldExcludeSuggestedVolunteers,
    suggestedVolunteerIds,
  ]);

  return (
    <>
      {moveTargets?.length && onMove ? (
        <div className="mb-3">
          <Button
            type="button"
            variant="outline"
            size={isTouch ? 'touch' : 'sm'}
            onClick={() => setMoving(!moving)}
          >
            {m.builder_ui_move()}
          </Button>
          {moving
            ? moveTargets.map((target) => (
                <Button
                  key={target.id}
                  type="button"
                  variant="ghost"
                  size={isTouch ? 'touch' : 'sm'}
                  // Still reachable by keyboard, so "Lotado" is read there too.
                  disabled={target.full}
                  focusableWhenDisabled
                  className="data-disabled:cursor-not-allowed data-disabled:opacity-50"
                  onClick={() => {
                    onMove(target.id);
                    setMoving(false);
                    onOpenChange(false);
                  }}
                >
                  {target.sectorName}
                  {target.full ? (
                    <span className="font-normal">
                      {m.builder_ui_move_full()}
                    </span>
                  ) : null}
                </Button>
              ))
            : null}
        </div>
      ) : null}
      <Input
        ref={searchInputRef}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={m.builder_ui_search_volunteers_placeholder()}
        aria-label={m.builder_ui_search_volunteers()}
        className={isTouch ? 'mb-3 text-sm' : 'mb-3 h-8 text-xs'}
      />

      {hasAssignment && onRemove && (
        <div className="mb-3 flex justify-end">
          <Button
            type="button"
            variant="outline"
            size={isTouch ? 'touch' : 'sm'}
            className={
              isTouch
                ? 'border-destructive/40 bg-destructive/5 text-destructive text-sm hover:bg-destructive/10'
                : 'border-destructive/40 bg-destructive/5 text-destructive text-xs hover:bg-destructive/10'
            }
            onClick={() => {
              onRemove();
              onOpenChange(false);
            }}
          >
            <UnlinkIcon className="size-3.5" />
            {m.builder_ui_unassign()}
          </Button>
        </div>
      )}

      {filtered.length === 0 && !hasSelectableSuggestions && (
        <p className="px-1 py-2 text-muted-foreground text-xs">
          {m.builder_ui_no_volunteers_match()}
        </p>
      )}
      <div className="max-h-64 space-y-1 overflow-y-auto">
        {[0, 1, 2, 3].map((rank) => {
          const matches = filtered.filter(
            (v) => availabilityRank(v.availabilityStatus) === rank,
          );
          const suggested =
            displayedSuggestions && onSelectSuggestion
              ? [
                  ...displayedSuggestions.safe,
                  ...displayedSuggestions.needsResponse,
                ].filter((suggestion) => {
                  const candidate = volunteers.find(
                    (v) => v.id === suggestion.id,
                  );
                  return (
                    candidate &&
                    !candidate.conflictReason &&
                    candidate.isQualified !== false &&
                    availabilityRank(candidate.availabilityStatus) === rank &&
                    candidate.name
                      .toLowerCase()
                      .includes(search.trim().toLowerCase())
                  );
                })
              : [];
          if (!matches.length && !suggested.length) return null;
          return (
            <div key={rank}>
              {suggested.length > 0 && onSelectSuggestion ? (
                <SuggestionList
                  suggestions={suggested}
                  title={rank === 0 ? m.builder_ui_recommended() : undefined}
                  highlightTop={rank === 0}
                  onAssign={(suggestion) => {
                    onSelectSuggestion(suggestion);
                    onOpenChange(false);
                  }}
                />
              ) : null}
              <ul className="flex flex-col gap-1">
                {matches.map((v) => (
                  <li key={v.id}>
                    <button
                      type="button"
                      data-testid="picker-option"
                      disabled={Boolean(v.conflictReason)}
                      className={cn(
                        'flex w-full items-center justify-between gap-3 rounded-md px-2 py-2 text-left text-xs hover:bg-muted/60',
                        isTouch && 'min-h-11 px-3 text-sm',
                        v.conflictReason && 'opacity-50',
                      )}
                      onClick={() => {
                        onSelect(v.id);
                        onOpenChange(false);
                      }}
                    >
                      <span className="min-w-0">
                        <span
                          className="block truncate font-medium"
                          data-testid="picker-option-name"
                        >
                          {v.name}
                        </span>
                        {v.conflictReason ? (
                          <span className="block text-muted-foreground">
                            {v.conflictReason}
                          </span>
                        ) : null}
                        {v.alreadyServingAssignments?.length ? (
                          v.alreadyServingAssignments.length === 1 ? (
                            <span className="mt-0.5 flex items-center gap-1 text-xs text-yellow-700 dark:text-yellow-300">
                              <TriangleAlertIcon className="size-3 shrink-0" />
                              {m.builder_ui_serving({
                                summary:
                                  v.alreadyServingAssignments[0]?.summary ?? '',
                              })}
                            </span>
                          ) : (
                            <details className="mt-0.5 text-xs text-yellow-700 dark:text-yellow-300">
                              <summary className="flex cursor-pointer items-center gap-1 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
                                <TriangleAlertIcon className="size-3 shrink-0" />
                                {m.builder_ui_serving_other({
                                  count: v.alreadyServingAssignments.length,
                                })}
                              </summary>
                              <ul className="mt-1 flex flex-col gap-1 pl-4 text-muted-foreground">
                                {v.alreadyServingAssignments.map(
                                  (assignment) => (
                                    <li key={assignment.detail}>
                                      {assignment.detail}
                                    </li>
                                  ),
                                )}
                              </ul>
                            </details>
                          )
                        ) : v.alreadyAssignedCount > 0 ? (
                          <span className="mt-0.5 block text-muted-foreground text-xs">
                            {v.alreadyAssignedCount === 1
                              ? m.builder_ui_assigned_one()
                              : m.builder_ui_assigned_many({
                                  count: v.alreadyAssignedCount,
                                })}
                          </span>
                        ) : null}
                      </span>
                      <Badge
                        className={cn(
                          'shrink-0',
                          STATUS_STYLE[v.availabilityStatus],
                        )}
                        data-testid={`picker-status-${v.id}`}
                      >
                        {labels[v.availabilityStatus]}
                      </Badge>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </>
  );
}

function deduplicateSuggestionGroups({
  suggestions,
}: DeduplicateSuggestionGroupsInput): SuggestionGroups {
  const seenVolunteerIds = new Set<string>();
  const deduplicate = (candidates: SuggestedVolunteer[]) =>
    candidates.filter((candidate) => {
      if (seenVolunteerIds.has(candidate.id)) return false;
      seenVolunteerIds.add(candidate.id);
      return true;
    });

  return {
    safe: deduplicate(suggestions.safe),
    needsResponse: deduplicate(suggestions.needsResponse),
  };
}
