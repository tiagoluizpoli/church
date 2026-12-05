import { getLocale } from '@church/i18n/runtime';
import { now } from '@church/time';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { useEffect, useMemo, useState } from 'react';
import {
  useBoardDragScroll,
  useDateStripDragScroll,
} from '../../../hooks/use-cycle-board-drag-scroll';
import type { CycleBuilderData } from '../../../hooks/use-cycle-builder';
import {
  assignableFits,
  buildCellDerivedIndex,
  buildShiftAssignmentIndex,
} from '../../../utils/builder/cycle-builder-assignment-index.utils';
import {
  churchDayOf,
  type DateMode,
  type DateSpanMode,
  dateLabel,
  deriveEventDates,
  enumerateDates,
  eventMatchesDateSpan,
  eventOccursOnDay,
  isDateWithinRange,
  timeLabel,
  weekdayForDayKey,
} from '../../../utils/builder/cycle-builder-date.utils';
import {
  draggedAssignment,
  draggedVolunteerId,
  dropTargetData,
} from '../../../utils/builder/cycle-builder-dnd.utils';
import {
  isAssignableFit,
  volunteerFitForShiftRole,
} from '../../../utils/builder/cycle-builder-fit.utils';
import { pool } from '../../../utils/builder/cycle-builder-pool.utils';
import {
  countWorkload,
  rankVolunteersForShiftRole,
} from '../../../utils/builder/cycle-builder-ranking.utils';
import {
  buildFocusLabel,
  type FocusedShift,
  findShiftContextById,
  focusKey,
  requirementHasRoom,
} from '../../../utils/builder/cycle-builder-shift-lookup.utils';
import { isActiveAssignment } from '../../../utils/scheduling-rules';
import {
  allowsAdding,
  allowsChanges,
  isStaffedEventTimeBlock,
  shiftVerdict,
} from '../../../utils/shift-verdict';
import {
  ProtoRailSlot,
  useProtoBoard,
} from '../swap-request/swap-request-board.prototype';
import { VolunteerCard } from '../volunteer-rail/volunteer-card';
import { VolunteerPoolSidebar } from '../volunteer-rail/volunteer-pool-sidebar';
import {
  type BoardDragIdentity,
  BoardDragIdentityContext,
} from './board-drag-identity';
import { CycleBuilderBoardGrid } from './cycle-builder-board-grid';
import type {
  CycleBuilderCellSelectInput,
  MoveAssignmentInput,
} from './cycle-builder-cell';
import type { FailedAssignmentWrite } from './cycle-builder-cell-parts';
import { CycleBuilderDateFilters } from './cycle-builder-date-filters';
import { CycleBuilderDateStrip } from './cycle-builder-date-strip';
import { FormControlSizeProvider } from '@/components/ui/form-control-size';
import type { BlockAvailability } from '@/features/scheduling/hooks/use-block-availability.types';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { toCycleDayKey } from '@/shared/utils/date';

const SHIFT_CLOCK_REFRESH_INTERVAL_MS = 30_000;

interface Props {
  data: CycleBuilderData;
  cycleStartDate?: string;
  cycleEndDate?: string;
  /** The days picked on the date strip; empty shows every date. */
  selectedDates: string[];
  onSelectedDatesChange: (dates: string[]) => void;
  selectedVolunteerId?: string;
  onSelectVolunteer: (id: string | undefined) => void;
  onSelectAssignment: (input: CycleBuilderCellSelectInput) => void;
  onRemoveAssignment: (id: string) => void;
  onMoveAssignment?: (input: MoveAssignmentInput) => void;
  /** Writes the server rejected, still shown in the cell they were made in. */
  failedWrites?: FailedAssignmentWrite[];
  onRetryFailedWrite?: (failedWriteId: string) => void;
  onDismissFailedWrite?: (failedWriteId: string) => void;
  /** Who answered available per block; absent before asking. */
  blockAvailability?: BlockAvailability;
}

export function CycleBuilderMatrix(props: Props) {
  const [currentInstant, setCurrentInstant] = useState(now);
  useEffect(() => {
    const timer = window.setInterval(() => {
      const instant = now();
      setCurrentInstant(instant);
    }, SHIFT_CLOCK_REFRESH_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, []);
  const isMobile = useMediaQuery('(max-width: 767px)');
  const { churchTimezone } = useTimezone();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  );
  const boardDragScroll = useBoardDragScroll();
  const dateStripDragScroll = useDateStripDragScroll();
  const [dateMode, setDateMode] = useState<DateMode>('event_dates');
  const [dateSpanMode, setDateSpanMode] = useState<DateSpanMode>('starts');
  const [rangeStart, setRangeStart] = useState('');
  const [rangeEnd, setRangeEnd] = useState('');
  const [eventQuery, setEventQuery] = useState('');
  const [weekday, setWeekday] = useState<number | null>(null);
  const [dateFiltersOpen, setDateFiltersOpen] = useState(false);
  const [focused, setFocused] = useState<FocusedShift | null>(null);
  // The volunteer under an in-flight drag. It drives a DragOverlay portal so the
  // dragged card floats above the whole board instead of translating in place
  // inside the rail's ScrollArea, which clipped it "behind the pane".
  const [dragIdentity, setDragIdentity] = useState<BoardDragIdentity | null>(
    null,
  );
  const draggingVolunteerId = dragIdentity?.volunteerId;
  const eventDates = useMemo(
    () =>
      deriveEventDates({ events: props.data.events, timeZone: churchTimezone }),
    [props.data.events, churchTimezone],
  );
  // Built once per query payload and read by every cell's picker; see
  // `buildShiftAssignmentIndex` for why this used to run per role per column.
  const shiftAssignmentIndex = useMemo(
    () =>
      buildShiftAssignmentIndex({ data: props.data, timeZone: churchTimezone }),
    [props.data, churchTimezone],
  );
  // `candidates()`/`recommendations()` are pure functions of a shift×role plus
  // this index, so — like the index itself — they only need recomputing when
  // the query payload changes, not on every render (a rail selection, a date
  // filter, or opening the filter Collapsible used to re-run them for every
  // visible cell for no reason).
  const cellDerivedByKey = useMemo(
    () =>
      buildCellDerivedIndex({ data: props.data, index: shiftAssignmentIndex }),
    [props.data, shiftAssignmentIndex],
  );
  const cycleStartDate = props.cycleStartDate
    ? toCycleDayKey(props.cycleStartDate)
    : (eventDates[0] ?? '');
  const cycleEndDate = props.cycleEndDate
    ? toCycleDayKey(props.cycleEndDate)
    : (eventDates.at(-1) ?? '');
  const allCycleDates = useMemo(
    () =>
      cycleStartDate && cycleEndDate
        ? enumerateDates({ startDate: cycleStartDate, endDate: cycleEndDate })
        : [],
    [cycleEndDate, cycleStartDate],
  );
  useEffect(() => {
    setRangeStart(cycleStartDate);
    setRangeEnd(cycleEndDate);
  }, [cycleEndDate, cycleStartDate]);
  const eventsForDate = useMemo(() => {
    const query = eventQuery.trim().toLocaleLowerCase();
    // Keyed over the cycle's own days *and* every day an event actually serves:
    // an event sitting outside the cycle bounds still has to resolve to a
    // column rather than silently dropping out of `dates` below.
    const keys = [...new Set([...allCycleDates, ...eventDates])].sort();
    return new Map(
      keys.map((date) => [
        date,
        props.data.events.filter(
          (event) =>
            eventOccursOnDay({ event, day: date, timeZone: churchTimezone }) &&
            (!query || event.title.toLocaleLowerCase().includes(query)) &&
            (dateMode !== 'event_dates' ||
              eventMatchesDateSpan({
                event,
                mode: dateSpanMode,
                rangeStart,
                rangeEnd,
                timeZone: churchTimezone,
              })),
        ),
      ]),
    );
  }, [
    allCycleDates,
    churchTimezone,
    dateMode,
    dateSpanMode,
    eventDates,
    eventQuery,
    props.data.events,
    rangeEnd,
    rangeStart,
  ]);
  const weekdayFilters = useMemo(() => {
    const counts = new Map<number, number>();
    for (const date of eventDates) {
      const day = weekdayForDayKey({ day: date });
      counts.set(day, (counts.get(day) ?? 0) + 1);
    }
    return [...counts].filter(([, count]) => count > 1).map(([day]) => day);
  }, [eventDates]);
  const dates = useMemo(() => {
    const matchesWeekday = (date: string) =>
      weekday === null || weekdayForDayKey({ day: date }) === weekday;
    if (dateMode === 'all_cycle_dates') {
      return allCycleDates.filter(
        (date) =>
          isDateWithinRange({ date, rangeStart, rangeEnd }) &&
          matchesWeekday(date),
      );
    }
    // Event-span filtering (dateSpanMode) already happened inside
    // `eventsForDate` — a date column earns its place here purely by still
    // having events left after that filter, not by its own raw position
    // relative to rangeStart/rangeEnd (a multi-day event can legitimately
    // "end within range" while its earlier days sit outside it).
    return eventDates.filter(
      (date) =>
        matchesWeekday(date) && (eventsForDate.get(date)?.length ?? 0) > 0,
    );
  }, [
    allCycleDates,
    dateMode,
    eventDates,
    eventsForDate,
    rangeEnd,
    rangeStart,
    weekday,
  ]);
  // A selected day the filters hide stays selected (the strip notes it) but
  // earns no column; with nothing selected every filtered date shows.
  // The URL is untrusted: a stale or foreign day is dropped, and a selection
  // that resolves to nothing falls back to every date.
  const selectedDates = useMemo(() => {
    const known = new Set<string>(eventsForDate.keys());
    return [...new Set(props.selectedDates)]
      .filter((date) => known.has(date))
      .sort();
  }, [eventsForDate, props.selectedDates]);
  const columns = selectedDates.length
    ? dates.filter((date) => selectedDates.includes(date))
    : dates;
  const filtersAreDefault =
    dateMode === 'event_dates' &&
    dateSpanMode === 'starts' &&
    rangeStart === cycleStartDate &&
    rangeEnd === cycleEndDate &&
    eventQuery === '' &&
    weekday === null;
  // A filter folded out of sight still has to announce itself, or the board
  // silently hides dates with nothing on screen saying why (B-4).
  const activeDateFilterCount =
    (dateSpanMode === 'starts' ? 0 : 1) +
    (rangeStart === cycleStartDate ? 0 : 1) +
    (rangeEnd === cycleEndDate ? 0 : 1) +
    (weekday === null ? 0 : 1);
  const clearFilters = () => {
    setDateMode('event_dates');
    setDateSpanMode('starts');
    setRangeStart(cycleStartDate);
    setRangeEnd(cycleEndDate);
    setEventQuery('');
    setWeekday(null);
  };
  // A failed write belongs to the cell the leader made it in, so it is indexed
  // by shift×role once rather than rescanned per cell per render.
  const failedWritesByCell = useMemo(() => {
    const byCell = new Map<string, FailedAssignmentWrite[]>();
    for (const failedWrite of props.failedWrites ?? []) {
      const key = focusKey({
        shiftRequirementId: failedWrite.shiftRequirementId,
      });
      const existing = byCell.get(key);
      if (existing) existing.push(failedWrite);
      else byCell.set(key, [failedWrite]);
    }
    return byCell;
  }, [props.failedWrites]);
  // PROTOTYPE #1402: covering a Swap request focuses the rail on that Assignment's spot.
  const proto = useProtoBoard();
  const coverAssignmentId = proto?.coverAssignmentId;
  const coverFocus = useMemo((): FocusedShift | null => {
    if (!coverAssignmentId) return null;
    for (const event of props.data.events)
      for (const block of event.eventTimeBlocks)
        for (const shift of block.shifts) {
          const assignment = shift.assignments.find(
            ({ id }) => id === coverAssignmentId,
          );
          const requirement = shift.requirements.find(
            ({ id }) => id === assignment?.shiftRequirementId,
          );
          if (!assignment || !requirement) continue;
          const roleName =
            props.data.roles.find(({ id }) => id === requirement.roleId)
              ?.name ?? '';
          const roleLabel = `${requirement.sectorName} · ${roleName}`;
          const eventTimeBlockLabel =
            shift.label ??
            `${timeLabel({ instant: shift.startTime, timeZone: churchTimezone })} – ${timeLabel({ instant: shift.endTime, timeZone: churchTimezone })}`;
          return {
            key: focusKey({ shiftRequirementId: requirement.id }),
            label: buildFocusLabel({
              roleLabel,
              eventTimeBlockLabel,
              eventTitle: event.title,
              dateText: dateLabel({
                day: churchDayOf({
                  value: event.start,
                  timeZone: churchTimezone,
                }),
                locale: getLocale(),
              }),
            }),
            shiftId: shift.shiftId,
            shiftRequirementId: requirement.id,
            roleId: requirement.roleId,
            roleLabel,
            eventTimeBlockLabel,
          };
        }
    return null;
  }, [coverAssignmentId, props.data, churchTimezone]);
  // Only when the cover starts or ends, so a data refresh keeps the leader's own focus.
  const coverKey = coverFocus?.key;
  // biome-ignore lint/correctness/useExhaustiveDependencies: prototype, keyed on the spot
  useEffect(() => {
    setFocused(coverFocus);
  }, [coverKey]);
  const covering = Boolean(
    coverFocus && focused?.shiftRequirementId === coverFocus.shiftRequirementId,
  );
  const focusedShift = useMemo(
    () =>
      focused
        ? findShiftContextById({ data: props.data, shiftId: focused.shiftId })
            ?.shift
        : undefined,
    [focused, props.data],
  );
  const focusedRanking = useMemo(
    () =>
      focused && focusedShift
        ? rankVolunteersForShiftRole({
            shift: focusedShift,
            roleId: focused.roleId,
            assignments: props.data.assignments,
          })
        : undefined,
    [focused, focusedShift, props.data.assignments],
  );
  const volunteers = useMemo(
    () =>
      pool({ data: props.data, shift: focusedShift, timeZone: churchTimezone }),
    [props.data, focusedShift, churchTimezone],
  );
  const canManageAnyRequirement = props.data.events.some((event) =>
    event.eventTimeBlocks.some(
      (eventTimeBlock) =>
        isStaffedEventTimeBlock(eventTimeBlock) &&
        eventTimeBlock.shifts.some((shift) => shift.requirements.length > 0),
    ),
  );
  const activeAssignments = useMemo(
    () =>
      props.data.assignments.filter((assignment) =>
        isActiveAssignment({ status: assignment.status }),
      ),
    [props.data.assignments],
  );
  const selectedName = volunteers.find(
    (volunteer) => volunteer.volunteerId === props.selectedVolunteerId,
  )?.volunteerName;
  // The full card model for the drag ghost — the pool row plus its live cycle
  // workload, so the floating overlay reads identically to its source card.
  const draggingVolunteer = useMemo(() => {
    if (!draggingVolunteerId) return null;
    const poolVolunteer = volunteers.find(
      (volunteer) => volunteer.volunteerId === draggingVolunteerId,
    );
    if (!poolVolunteer) return null;
    const workload = countWorkload({ assignments: activeAssignments });
    return {
      ...poolVolunteer,
      workloadCount: workload.get(poolVolunteer.volunteerId) ?? 0,
    };
  }, [draggingVolunteerId, volunteers, activeAssignments]);
  // Use the same assignment path for focused picks and board actions. A full
  // role can still be focused, so the rail asks for room as the cell does.
  const focusedRoleCanTakeAssignment = Boolean(
    covering ||
      (focused &&
        focusedShift &&
        allowsAdding({
          verdict: shiftVerdict({
            shift: focusedShift,
            currentInstant,
            requirement: {
              roleId: focused.roleId,
              hasRoom: requirementHasRoom({
                shift: focusedShift,
                shiftRequirementId: focused.shiftRequirementId,
              }),
            },
          }),
        })),
  );
  // Everyone the leader may commit to the focused shift, each carrying the tier
  // that pick would land in — so the rail's own button can say what the pick
  // costs instead of presenting a conflict commit as frictionless (B-2).
  // Only Role holders without a conflicting assignment can be offered here.
  const focusedShiftAssigneeIds = useMemo(
    () =>
      focusedShift
        ? new Set(
            focusedShift.assignments
              .filter((assignment) =>
                isActiveAssignment({ status: assignment.status }),
              )
              .map((assignment) => assignment.volunteerId),
          )
        : null,
    [focusedShift],
  );
  const assignableFocusedVolunteerFits = useMemo(
    () =>
      focused && focusedShift && focusedRoleCanTakeAssignment
        ? assignableFits({
            shift: focusedShift,
            roleId: focused.roleId,
            excludedVolunteerIds: focusedShiftAssigneeIds,
          })
        : undefined,
    [
      focused,
      focusedShift,
      focusedRoleCanTakeAssignment,
      focusedShiftAssigneeIds,
    ],
  );
  // PROTOTYPE #1402: the phone sheet lists the same ranked candidates as the rail.
  const setProtoCandidates = proto?.setCandidates;
  useEffect(() => {
    if (!setProtoCandidates || !covering) return;
    const fits = assignableFocusedVolunteerFits;
    setProtoCandidates(
      (focusedRanking?.ids ?? [])
        .filter((id) => fits?.has(id))
        .map((id) => ({
          id,
          name:
            volunteers.find((volunteer) => volunteer.volunteerId === id)
              ?.volunteerName ?? id,
          ideal: id === focusedRanking?.idealVolunteerId,
          needsReason: fits?.get(id) === 'unavailable',
        })),
    );
  }, [
    setProtoCandidates,
    covering,
    focusedRanking,
    assignableFocusedVolunteerFits,
    volunteers,
  ]);
  const assignFocusedVolunteer = (volunteerId: string) => {
    if (covering) {
      proto?.onCoverPicked(
        volunteers.find((volunteer) => volunteer.volunteerId === volunteerId)
          ?.volunteerName ?? volunteerId,
      );
      return;
    }
    if (!focused || !focusedShift || !focusedRoleCanTakeAssignment) return;
    // The Shift may have started since the last clock refresh.
    const verdict = shiftVerdict({
      shift: focusedShift,
      currentInstant: now(),
    });
    if (!allowsChanges({ verdict })) return;
    if (focusedShiftAssigneeIds?.has(volunteerId)) return;
    const fit = volunteerFitForShiftRole({
      shift: focusedShift,
      roleId: focused.roleId,
      volunteerId,
    });
    if (!isAssignableFit({ fit })) return;
    props.onSelectAssignment({
      volunteerId,
      shiftId: focused.shiftId,
      shiftRequirementId: focused.shiftRequirementId,
      roleId: focused.roleId,
      volunteerName: volunteers.find(
        (volunteer) => volunteer.volunteerId === volunteerId,
      )?.volunteerName,
      eventTimeBlockLabel: focused.eventTimeBlockLabel,
      // Whatever this pick has to justify — currently unavailability —
      // comes from the shared predicate, never from this call
      // site's own reading of the tier (FR-016).
      unavailable: fit.tier === 'unavailable',
    });
    setFocused(null);
  };
  return (
    <FormControlSizeProvider size={isMobile ? 'touch' : 'default'}>
      <div className="surface-panel space-y-4 p-4">
        <CycleBuilderDateFilters
          open={dateFiltersOpen}
          onOpenChange={setDateFiltersOpen}
          eventQuery={eventQuery}
          onEventQueryChange={setEventQuery}
          dateMode={dateMode}
          onDateModeChange={setDateMode}
          dateSpanMode={dateSpanMode}
          onDateSpanModeChange={setDateSpanMode}
          rangeStart={rangeStart}
          onRangeStartChange={setRangeStart}
          rangeEnd={rangeEnd}
          onRangeEndChange={setRangeEnd}
          cycleStartDate={cycleStartDate}
          cycleEndDate={cycleEndDate}
          weekdayFilters={weekdayFilters}
          weekday={weekday}
          onWeekdayChange={setWeekday}
          activeDateFilterCount={activeDateFilterCount}
          filtersAreDefault={filtersAreDefault}
          onClearFilters={clearFilters}
          visibleDateCount={columns.length}
          totalDateCount={dates.length}
        />
        <CycleBuilderDateStrip
          selectedDates={selectedDates}
          onSelectedDatesChange={props.onSelectedDatesChange}
          dates={dates}
          eventsForDate={eventsForDate}
          dragScroll={dateStripDragScroll}
        />
        <DndContext
          sensors={sensors}
          onDragStart={(event) =>
            setDragIdentity({
              volunteerId: draggedVolunteerId({ active: event.active }),
              assignment: draggedAssignment({ active: event.active }),
            })
          }
          onDragCancel={() => setDragIdentity(null)}
          onDragEnd={(event) => {
            setDragIdentity(null);
            const moving = draggedAssignment({ active: event.active });
            const target = dropTargetData({ over: event.over ?? null });
            if (moving) {
              if (
                target?.shiftId === moving.shiftId &&
                target.shiftRequirementId &&
                target.shiftRequirementId !== moving.shiftRequirementId
              ) {
                const context = findShiftContextById({
                  data: props.data,
                  shiftId: moving.shiftId,
                });
                const requirement = context?.shift.requirements.find(
                  (item) => item.id === target.shiftRequirementId,
                );
                if (requirement?.roleId === moving.roleId)
                  props.onMoveAssignment?.({
                    assignmentId: moving.assignmentId,
                    shiftRequirementId: target.shiftRequirementId,
                  });
              }
              return;
            }
            const volunteerId = draggedVolunteerId({ active: event.active });
            if (volunteerId && target?.shiftId && target.shiftRequirementId) {
              const shiftContext = findShiftContextById({
                data: props.data,
                shiftId: target.shiftId,
              });
              const shift = shiftContext?.shift;
              const requirement = shift?.requirements.find(
                (item) => item.id === target.shiftRequirementId,
              );
              const roleName = props.data.roles.find(
                (role) => role.id === requirement?.roleId,
              )?.name;
              if (!shiftContext || !shift || !requirement || !roleName) return;
              const roleLabel = `${requirement.sectorName} · ${roleName}`;
              {
                const eventTimeBlockLabel =
                  shift.label ??
                  `${timeLabel({ instant: shift.startTime, timeZone: churchTimezone })} – ${timeLabel({ instant: shift.endTime, timeZone: churchTimezone })}`;
                setFocused({
                  key: focusKey({
                    shiftRequirementId: target.shiftRequirementId,
                  }),
                  label: buildFocusLabel({
                    roleLabel,
                    eventTimeBlockLabel,
                    eventTitle: shiftContext.event.title,
                    dateText: dateLabel({
                      day: churchDayOf({
                        value: shiftContext.event.start,
                        timeZone: churchTimezone,
                      }),
                      locale: getLocale(),
                    }),
                  }),
                  shiftId: target.shiftId,
                  shiftRequirementId: target.shiftRequirementId,
                  roleId: requirement.roleId,
                  roleLabel,
                  eventTimeBlockLabel,
                });
              }
              // Carry availability to the shared assignment path.
              const droppedFit = volunteerFitForShiftRole({
                shift,
                roleId: requirement.roleId,
                volunteerId,
              });
              props.onSelectAssignment({
                volunteerId,
                shiftId: target.shiftId,
                shiftRequirementId: target.shiftRequirementId,
                roleId: requirement.roleId,
                assignmentId: target.assignmentId,
                unavailable: droppedFit.tier === 'unavailable',
              });
            }
          }}
        >
          {/* 23.75rem = 380px. Widened from 320px so the AE card's three
              columns each keep their own band instead of the roles line and
              the recency block fighting for the same width. */}
          <BoardDragIdentityContext.Provider value={dragIdentity}>
            <div className="grid grid-cols-1 items-stretch gap-5 xl:grid-cols-[minmax(0,1fr)_23.75rem]">
              <CycleBuilderBoardGrid
                currentInstant={currentInstant}
                blockAvailability={props.blockAvailability}
                data={props.data}
                timeZone={churchTimezone}
                columns={columns}
                eventsForDate={eventsForDate}
                cellDerivedByKey={cellDerivedByKey}
                failedWritesByCell={failedWritesByCell}
                selectedVolunteerId={props.selectedVolunteerId}
                selectedVolunteerName={selectedName}
                focusedKey={focused?.key}
                onFocusRequirement={setFocused}
                onClearFocus={() => setFocused(null)}
                onSelectAssignment={props.onSelectAssignment}
                onRemoveAssignment={props.onRemoveAssignment}
                onMoveAssignment={props.onMoveAssignment}
                onRetryFailedWrite={props.onRetryFailedWrite}
                onDismissFailedWrite={props.onDismissFailedWrite}
                filtersAreDefault={filtersAreDefault}
                onClearFilters={clearFilters}
                dragScroll={boardDragScroll}
              />
              <fieldset
                disabled={!canManageAnyRequirement}
                className="contents"
              >
                <VolunteerPoolSidebar
                  volunteers={volunteers}
                  assignments={activeAssignments}
                  roles={props.data.roles}
                  selectedVolunteerId={props.selectedVolunteerId}
                  onSelectVolunteer={
                    canManageAnyRequirement
                      ? props.onSelectVolunteer
                      : undefined
                  }
                  focusedVolunteerIds={focusedRanking?.ids}
                  focusLabel={focused?.label}
                  idealVolunteerId={focusedRanking?.idealVolunteerId}
                  assignableVolunteerFits={assignableFocusedVolunteerFits}
                  onAssignFocusedVolunteer={
                    focused && focusedRoleCanTakeAssignment
                      ? assignFocusedVolunteer
                      : undefined
                  }
                  onClearFocus={
                    covering
                      ? undefined
                      : focused
                        ? () => setFocused(null)
                        : undefined
                  }
                  top={<ProtoRailSlot />}
                  className={
                    proto
                      ? 'xl:sticky xl:top-20 xl:h-auto xl:max-h-[calc(100vh-6rem)] xl:self-start'
                      : undefined
                  }
                />
              </fieldset>
            </div>
          </BoardDragIdentityContext.Provider>
          {/* The drag ghost lives in a portal above the whole layout, so it
              floats over the board instead of being clipped by the rail's
              scroll container. */}
          <DragOverlay>
            {draggingVolunteer ? (
              <VolunteerCard volunteer={draggingVolunteer} isOverlay />
            ) : null}
          </DragOverlay>
        </DndContext>
      </div>
    </FormControlSizeProvider>
  );
}
