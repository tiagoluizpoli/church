import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { now } from '@lunalabs/time';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  useBoardDragScroll,
  useDateStripDragScroll,
} from '../../../hooks/use-cycle-board-drag-scroll';
import type { CycleBuilderData } from '../../../hooks/use-cycle-builder';
import {
  assignableFits,
  buildShiftAssignmentIndex,
} from '../../../utils/builder/cycle-builder-assignment-index.utils';
import {
  churchDayOf,
  dateLabel,
  deriveEventDates,
  enumerateDates,
  eventMatchesDateSpan,
  eventOccursOnDay,
  isDateWithinRange,
  timeLabel,
  weekdayForDayKey,
} from '../../../utils/builder/cycle-builder-date.utils';
import type {
  DateMode,
  DateSpanMode,
} from '../../../utils/builder/cycle-builder-date.utils.types';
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
import {
  readDateRowMemory,
  writeDateRowMemory,
} from '../../../utils/builder/date-row-memory';
import { isActiveAssignment } from '../../../utils/scheduling-rules';
import {
  allowsAdding,
  allowsChanges,
  isStaffedEventTimeBlock,
  shiftVerdict,
} from '../../../utils/shift-verdict';
import { BoardPickerIndexContext } from '../assignment/assignment-picker-index';
import {
  useSwapCover,
  useSwapRequests,
} from '../swap-request/swap-request-context';
import { SwapRequestRailHeading } from '../swap-request/swap-request-rail-heading';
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
import { PickShiftLine } from './pick-shift-line';
import { FormControlSizeProvider } from '@/components/ui/form-control-size';
import type { BlockAvailability } from '@/features/scheduling/hooks/use-block-availability.types';
import { useMediaQuery, XL_MEDIA_QUERY } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { toCycleDayKey } from '@/shared/utils/date';

const SHIFT_CLOCK_REFRESH_INTERVAL_MS = 30_000;
// Module-level: fresh options each render give dnd-kit new sensors, which
// re-renders every draggable and droppable on the board.
const POINTER_SENSOR_OPTIONS = { activationConstraint: { distance: 4 } };
const SILENT_ANNOUNCEMENTS = {
  onDragStart: () => undefined,
  onDragOver: () => undefined,
  onDragEnd: () => undefined,
  onDragCancel: () => undefined,
};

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
  onMoveRefused?: (message: string) => void;
  /** Writes the server rejected, still shown in the cell they were made in. */
  failedWrites?: FailedAssignmentWrite[];
  onRetryFailedWrite?: (failedWriteId: string) => void;
  onDismissFailedWrite?: (failedWriteId: string) => void;
  /** Who answered available per block; absent before asking. */
  blockAvailability?: BlockAvailability;
  /** A past Cycle or a locked Module: nothing on the board changes. */
  readOnly?: boolean;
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
  const sensors = useSensors(useSensor(PointerSensor, POINTER_SENSOR_OPTIONS));
  const boardDragScroll = useBoardDragScroll();
  const dateStripDragScroll = useDateStripDragScroll();
  const [dateRow, setDateRow] = useState(readDateRowMemory);
  const { hidden: dateRowHidden, mode: dateMode } = dateRow;
  const chooseDates = (choice: 'hidden' | DateMode) => {
    const next =
      choice === 'hidden'
        ? { hidden: true, mode: dateMode }
        : { hidden: false, mode: choice };
    setDateRow(next);
    writeDateRowMemory(next);
  };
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
  // Built once per query payload; only an open picker reads it (see `BoardPickerIndexContext`).
  const shiftAssignmentIndex = useMemo(
    () =>
      buildShiftAssignmentIndex({ data: props.data, timeZone: churchTimezone }),
    [props.data, churchTimezone],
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
    // column rather than silently dropping out of `dates` below. Read by day
    // only (`get`, and a Set of the keys), so the keys need no order.
    const keys = new Set([...allCycleDates, ...eventDates]);
    return new Map(
      [...keys].map((date) => [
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
  // that resolves to nothing falls back to every date. The route hands the
  // days over deduplicated and sorted (`assign.tsx`), and filtering keeps that.
  const selectedDates = useMemo(() => {
    const known = new Set<string>(eventsForDate.keys());
    return [...new Set(props.selectedDates)].filter((date) => known.has(date));
  }, [eventsForDate, props.selectedDates]);
  const columns = selectedDates.length
    ? dates.filter((date) => selectedDates.includes(date))
    : dates;
  const filtersAreDefault =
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
  const { coveringAssignmentId, sheetRail } = useSwapCover();
  const { openRequestByAssignment } = useSwapRequests();
  const coveringRequest = coveringAssignmentId
    ? openRequestByAssignment.get(coveringAssignmentId)
    : undefined;
  const coveringAssignment = props.data.assignments.find(
    ({ id }) => id === coveringAssignmentId,
  );
  // While covering, the rail ranks for the covered spot, through the same focus it ranks any cell by.
  const railFocus = useMemo<FocusedShift | null>(
    () =>
      coveringAssignment?.shiftId && coveringRequest
        ? {
            key: focusKey({
              shiftRequirementId: coveringAssignment.shiftRequirementId,
            }),
            label: '',
            shiftId: coveringAssignment.shiftId,
            shiftRequirementId: coveringAssignment.shiftRequirementId,
            roleId: coveringAssignment.roleId,
            roleLabel: `${coveringRequest.sectorName} · ${coveringRequest.roleName}`,
            eventTimeBlockLabel: m.builder_ui_this_shift(),
          }
        : focused,
    [coveringAssignment, coveringRequest, focused],
  );
  const covering = railFocus !== focused;
  const focusedShift = useMemo(
    () =>
      railFocus
        ? findShiftContextById({ data: props.data, shiftId: railFocus.shiftId })
            ?.shift
        : undefined,
    [railFocus, props.data],
  );
  const focusedRanking = useMemo(
    () =>
      railFocus && focusedShift
        ? rankVolunteersForShiftRole({
            shift: focusedShift,
            roleId: railFocus.roleId,
            assignments: props.data.assignments,
          })
        : undefined,
    [railFocus, focusedShift, props.data.assignments],
  );
  const volunteers = useMemo(
    () =>
      pool({ data: props.data, shift: focusedShift, timeZone: churchTimezone }),
    [props.data, focusedShift, churchTimezone],
  );
  // The rail is only for assigning: it goes when no Shift can take a change.
  const canAssignAnywhere =
    !props.readOnly &&
    props.data.events.some((event) =>
      event.eventTimeBlocks.some(
        (eventTimeBlock) =>
          isStaffedEventTimeBlock(eventTimeBlock) &&
          eventTimeBlock.shifts.some(
            (shift) =>
              shift.requirements.length > 0 &&
              allowsChanges({
                verdict: shiftVerdict({ shift, currentInstant }),
              }),
          ),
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
    railFocus &&
      focusedShift &&
      (covering ? allowsChanges : allowsAdding)({
        verdict: shiftVerdict({
          shift: focusedShift,
          currentInstant,
          requirement: {
            roleId: railFocus.roleId,
            hasRoom: requirementHasRoom({
              shift: focusedShift,
              shiftRequirementId: railFocus.shiftRequirementId,
            }),
          },
        }),
      }),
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
              // A deleted account's place (spec #1545) names nobody.
              .flatMap(({ volunteerId }) => (volunteerId ? [volunteerId] : [])),
          )
        : null,
    [focusedShift],
  );
  const assignableFocusedVolunteerFits = useMemo(
    () =>
      railFocus && focusedShift && focusedRoleCanTakeAssignment
        ? assignableFits({
            shift: focusedShift,
            roleId: railFocus.roleId,
            excludedVolunteerIds: focusedShiftAssigneeIds,
          })
        : undefined,
    [
      railFocus,
      focusedShift,
      focusedRoleCanTakeAssignment,
      focusedShiftAssigneeIds,
    ],
  );
  const assignFocusedVolunteer = (volunteerId: string) => {
    if (!railFocus || !focusedShift || !focusedRoleCanTakeAssignment) return;
    // The Shift may have started since the last clock refresh.
    const verdict = shiftVerdict({
      shift: focusedShift,
      currentInstant: now(),
    });
    if (!allowsChanges({ verdict })) return;
    if (focusedShiftAssigneeIds?.has(volunteerId)) return;
    const fit = volunteerFitForShiftRole({
      shift: focusedShift,
      roleId: railFocus.roleId,
      volunteerId,
    });
    if (!isAssignableFit({ fit })) return;
    props.onSelectAssignment({
      volunteerId,
      shiftId: railFocus.shiftId,
      shiftRequirementId: railFocus.shiftRequirementId,
      roleId: railFocus.roleId,
      // While covering, the pick replaces the covered Assignment.
      assignmentId: covering ? coveringAssignmentId : undefined,
      volunteerName: volunteers.find(
        (volunteer) => volunteer.volunteerId === volunteerId,
      )?.volunteerName,
      eventTimeBlockLabel: railFocus.eventTimeBlockLabel,
      // Whatever this pick has to justify — currently unavailability —
      // comes from the shared predicate, never from this call
      // site's own reading of the tier (FR-016).
      unavailable: fit.tier === 'unavailable',
    });
    setFocused(null);
  };
  // Below `xl` the rail sits under the board: a pick there takes the leader up.
  const railBeside = useMediaQuery(XL_MEDIA_QUERY);
  const [picked, setPicked] = useState<{
    volunteerId: string;
    assignedCount: number;
  } | null>(null);
  const assignedTo = (volunteerId: string) =>
    activeAssignments.filter(
      (assignment) => assignment.volunteerId === volunteerId,
    ).length;
  // One more Assignment of theirs means the Shift was chosen.
  if (picked && assignedTo(picked.volunteerId) !== picked.assignedCount) {
    setPicked(null);
  }
  const selectVolunteer = (volunteerId: string | undefined) => {
    setPicked(
      volunteerId && volunteerId !== props.selectedVolunteerId
        ? { volunteerId, assignedCount: assignedTo(volunteerId) }
        : null,
    );
    props.onSelectVolunteer(volunteerId);
  };
  // Cancelar and Escape: back to the name they came from.
  const cancelPick = (volunteerId: string) => {
    selectVolunteer(volunteerId);
    const button = document.querySelector<HTMLElement>(
      `[data-testid="volunteer-select-shift"][data-volunteer-id="${volunteerId}"]`,
    );
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: 'center' });
  };
  const pickingId =
    !railBeside && picked?.volunteerId === props.selectedVolunteerId
      ? picked?.volunteerId
      : undefined;
  const rail = canAssignAnywhere ? (
    <VolunteerPoolSidebar
      volunteers={volunteers}
      assignments={activeAssignments}
      roles={props.data.roles}
      selectedVolunteerId={props.selectedVolunteerId}
      onSelectVolunteer={selectVolunteer}
      focusedVolunteerIds={focusedRanking?.ids}
      focusLabel={railFocus?.label}
      idealVolunteerId={focusedRanking?.idealVolunteerId}
      assignableVolunteerFits={assignableFocusedVolunteerFits}
      onAssignFocusedVolunteer={
        railFocus && focusedRoleCanTakeAssignment
          ? assignFocusedVolunteer
          : undefined
      }
      onClearFocus={focused ? () => setFocused(null) : undefined}
      coverHeading={
        covering && coveringRequest ? (
          <SwapRequestRailHeading request={coveringRequest} />
        ) : undefined
      }
    />
  ) : null;
  return (
    <FormControlSizeProvider size={isMobile ? 'touch' : 'default'}>
      <div className="surface-panel space-y-4 p-4">
        <CycleBuilderDateFilters
          open={dateFiltersOpen}
          onOpenChange={setDateFiltersOpen}
          eventQuery={eventQuery}
          onEventQueryChange={setEventQuery}
          dateChoice={dateRowHidden ? 'hidden' : dateMode}
          onDateChoiceChange={chooseDates}
          selectedDates={selectedDates}
          onClearSelectedDates={() => props.onSelectedDatesChange([])}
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
          totalDateCount={
            (dateMode === 'all_cycle_dates' ? allCycleDates : eventDates).length
          }
        />
        {dateRowHidden ? null : (
          <CycleBuilderDateStrip
            selectedDates={selectedDates}
            onSelectedDatesChange={props.onSelectedDatesChange}
            dates={dates}
            eventsForDate={eventsForDate}
            dragScroll={dateStripDragScroll}
          />
        )}
        <DndContext
          sensors={sensors}
          // Moved and refused are spoken in our words by the builder's own
          // live region; dnd-kit's English defaults would talk over it.
          accessibility={{ announcements: SILENT_ANNOUNCEMENTS }}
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
                target?.shiftId &&
                target.shiftRequirementId &&
                target.shiftRequirementId !== moving.shiftRequirementId
              ) {
                const shift = findShiftContextById({
                  data: props.data,
                  shiftId: target.shiftId,
                })?.shift;
                const requirement = shift?.requirements.find(
                  (item) => item.id === target.shiftRequirementId,
                );
                if (
                  !shift ||
                  target.shiftId !== moving.shiftId ||
                  requirement?.roleId !== moving.roleId
                )
                  props.onMoveRefused?.(m.builder_ui_move_refused_elsewhere());
                else if (
                  !requirementHasRoom({
                    shift,
                    shiftRequirementId: target.shiftRequirementId,
                  })
                )
                  props.onMoveRefused?.(m.builder_ui_move_refused_full());
                else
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
            <div
              className={cn(
                'grid grid-cols-1 items-stretch gap-5',
                rail && 'xl:grid-cols-[minmax(0,1fr)_23.75rem]',
              )}
            >
              <BoardPickerIndexContext.Provider value={shiftAssignmentIndex}>
                <CycleBuilderBoardGrid
                  currentInstant={currentInstant}
                  readOnly={props.readOnly}
                  blockAvailability={props.blockAvailability}
                  data={props.data}
                  timeZone={churchTimezone}
                  columns={columns}
                  eventsForDate={eventsForDate}
                  failedWritesByCell={failedWritesByCell}
                  selectedVolunteerId={props.selectedVolunteerId}
                  selectedVolunteerName={selectedName}
                  // One outline while covering: the covered chip's own.
                  focusedKey={covering ? undefined : focused?.key}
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
              </BoardPickerIndexContext.Provider>
              {/* On a phone, while covering, the sheet holds the rail: no list far below. */}
              {covering && sheetRail && rail
                ? createPortal(rail, sheetRail)
                : rail}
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
        {pickingId && selectedName ? (
          <PickShiftLine
            key={pickingId}
            volunteerName={selectedName}
            onCancel={() => cancelPick(pickingId)}
          />
        ) : null}
      </div>
    </FormControlSizeProvider>
  );
}
