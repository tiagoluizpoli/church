import { appConfig } from '@church/app-config';
import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import {
  DownloadIcon,
  HistoryIcon,
  SendIcon,
  WandSparklesIcon,
} from 'lucide-react';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { toast } from 'sonner';
import './cycle-builder.css';
import { useBoardAccess } from '../../hooks/use-board-access';
import { CYCLE_BUILDER_QUERY_KEY } from '../../hooks/use-cycle-builder';
import type { CycleBuilderData } from '../../hooks/use-cycle-builder.types';
import {
  type CycleBuilderMutations,
  useCycleBuilderActions,
} from '../../hooks/use-cycle-builder-actions';
import { proposalAdditionKey } from '../../utils/builder/assignment-proposal.utils';
import {
  churchDayOf,
  dateLabel,
  timeLabel,
} from '../../utils/builder/cycle-builder-date.utils';
import {
  summarizeCycleCounts,
  summarizeCycleStaffing,
} from '../../utils/builder/cycle-builder-staffing.utils';
import { isCancelledEvent } from '../../utils/scheduling-rules';
import { UnavailableConfirmDialog } from './assignment/unavailable-confirm-dialog';
import {
  AssignmentProposalPreview,
  type ProposalApplyState,
  ProposalLoading,
  type ProposalSelection,
} from './assignment-proposal-preview';
import { AuditLogPanel } from './audit-log-panel';
import type { CycleBuilderCellSelectInput } from './board/cycle-builder-cell.types';
import { CycleBuilderMatrix } from './board/cycle-builder-matrix';
import { RecentlyAddedProvider } from './board/recently-added-context';
import {
  CycleBuilderAnswersActions,
  CycleBuilderAnswersMeter,
} from './cycle-builder-answers';
import { CycleBuilderHeader } from './cycle-builder-header';
import { CycleBuilderWorkBar, StaffingMeter } from './cycle-builder-work-bar';
import type { WorkBarAction } from './cycle-builder-work-bar.types';
import {
  SwapRequestNextButton,
  SwapRequestSheet,
} from './swap-request/swap-request-balloon';
import type { LeaderSwapRequest } from './swap-request/swap-request-balloon.types';
import {
  SwapRequestBoardProvider,
  useSwapRequestCoverState,
} from './swap-request/swap-request-context';
import type {
  CoveredInput,
  CoverPick,
} from './swap-request/swap-request-flow.types';
import { SwapRequestOutcomeSheet } from './swap-request/swap-request-outcome';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { WorkspacePage } from '@/components/workspace-page';
import type { CycleBuilderHeaderProps } from '@/features/scheduling/components/builder/cycle-builder-header.types';
import { useBlockAvailability } from '@/features/scheduling/hooks/use-block-availability';
import { LG_MEDIA_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import type { ApplyAssignmentProposalBodyExcludedAdditionsItem } from '@/infrastructure/api/churchAPI.schemas';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { randomId } from '@/shared/utils/id';
import { requestErrorMessage } from '@/shared/utils/request-error-message';
import { adminApi } from '@/utils/api-instances';

interface CycleBuilderProps {
  data: CycleBuilderData;
  onSendUpdates?: () => void;
  isSendingUpdates?: boolean;
  cycleId: string;
  ministryId: string;
  cycleName?: string;
  /** Named in the title beside the Cycle, as on Horários. */
  ministryName?: string;
  cycleStartDate?: string;
  cycleEndDate?: string;
  createAssignment: CycleBuilderMutations['createAssignment'];
  deleteAssignment: CycleBuilderMutations['deleteAssignment'];
  reassignAssignment: CycleBuilderMutations['reassignAssignment'];
  moveAssignment?: CycleBuilderMutations['moveAssignment'];
  syncedAt?: number;
  isRefreshing?: boolean;
  /** The leader list for this Schedule: drives the ⚠ and the request sheet. */
  swapRequests?: LeaderSwapRequest[];
  selectedSwapRequestId?: string;
  onSelectSwapRequest?: (swapRequestId: string | undefined) => void;
  /** The date strip's selected days, kept in the route's `?days=`. */
  selectedDates: string[];
  onSelectedDatesChange: (dates: string[]) => void;
  /** Exportar's surface, owned by the route because its URL can open it. */
  exportAction?: ReactNode;
  /** Opens Exportar, from its button or the "Mais ações" row. */
  onOpenExport?: () => void;
  /** The Schedule page / Montar escala switch, first in the action bar. */
  screenSwitch?: ReactNode;
  /** Publicar, owned by the route; shown while an Event can be published. */
  publishAction?: ReactNode;
  /** The server's Cycle state says it is past: the Schedule is a record. */
  pastCycle?: boolean;
  /** The Schedule's stage, from its summary, for the header line. */
  stage?: CycleBuilderHeaderProps['stage'];
}

const EMPTY_SWAP_REQUESTS: LeaderSwapRequest[] = [];

export function CycleBuilder({
  data,
  onSendUpdates,
  isSendingUpdates = false,
  cycleId,
  ministryId,
  cycleName,
  ministryName,
  cycleStartDate,
  cycleEndDate,
  createAssignment,
  deleteAssignment,
  reassignAssignment,
  moveAssignment,
  syncedAt,
  isRefreshing,
  swapRequests = EMPTY_SWAP_REQUESTS,
  selectedSwapRequestId,
  onSelectSwapRequest,
  selectedDates,
  onSelectedDatesChange,
  exportAction,
  onOpenExport,
  screenSwitch,
  publishAction,
  pastCycle = false,
  stage,
}: CycleBuilderProps) {
  const { auditPanel } = appConfig.parked;
  // Below `lg` the work bar keeps its primary inline and folds the rest into "Mais ações".
  const compact = !useMediaQuery(LG_MEDIA_QUERY);
  const [selectedVolunteerId, setSelectedVolunteerId] = useState<
    string | undefined
  >();
  const { churchTimezone } = useTimezone();
  const [auditOpen, setAuditOpen] = useState(false);
  const [pendingRemovalId, setPendingRemovalId] = useState<string | null>(null);
  const staffing = summarizeCycleStaffing({ data });
  const counts = summarizeCycleCounts({ data, assignedCount: staffing.filled });
  const publishableEvents = data.events.filter(
    (event) =>
      !isCancelledEvent({ eventStatus: event.status }) &&
      (event.state === 'assigning' || event.state === 'availability_requested'),
  );
  const published = data.events.some((event) => event.state === 'published');
  // Asked once any Event's availability was requested, even if since published.
  const asked = publishableEvents.length > 0 || published;
  // Who answered available per block, for each Shift's footer; read by the same "asked" as Respostas.
  const blockAvailability = useBlockAvailability({
    ministryId,
    cycleId,
    asked,
    answersOpen: data.events.some(
      (event) => event.state === 'availability_requested',
    ),
    past: pastCycle,
  });
  const boardAccess = useBoardAccess({ ministryId });
  // A past Cycle is a record, a locked Module read-only: nothing that writes shows.
  const readOnly = pastCycle || !boardAccess.changesSchedule;
  const proposalHidden =
    readOnly || (publishableEvents.length === 0 && published);
  const proposalDisabledReason =
    publishableEvents.length === 0
      ? m.builder_proposal_disabled_no_availability()
      : null;
  const queryClient = useQueryClient();
  const refreshBoard = () =>
    void queryClient.invalidateQueries({ queryKey: CYCLE_BUILDER_QUERY_KEY });
  // One key per reviewed preview and exclusion set: every retry of the same
  // selection resends its key, so a lost response is recovered rather than
  // applied twice, and a changed selection never reuses one (ADR 0013).
  const applicationKeys = useRef(new Map<string, string>());
  // Picks the leader left out, mirrored here (a ref: the board must not
  // re-render on each toggle) so a fresh review after a refusal keeps every
  // exclusion that still names a pair of the new proposal.
  const exclusions = useRef<ReadonlySet<string>>(new Set());
  // Each request carries its run number; Cancel moves past it, so a response
  // that lands after the leader cancelled is never reported as an error.
  const proposalRun = useRef(0);
  // A read, kept only in memory: discarding it writes nothing.
  const proposal = useMutation({
    mutationFn: (_run: number) =>
      adminApi.getAssignmentProposal(cycleId, { ministryId }),
    onSuccess: ({ additions }) => {
      applicationKeys.current = new Map();
      const valid = new Set(additions.map(proposalAdditionKey));
      // Runs before the new proposal renders, so the review starts pruned.
      exclusions.current = new Set(
        [...exclusions.current].filter((key) => valid.has(key)),
      );
    },
    onError: (_error, run) => {
      if (run !== proposalRun.current) return;
      toast.error(m.builder_proposal_error());
      // The Schedule may have moved on (e.g. published elsewhere).
      refreshBoard();
    },
  });
  const [recentlyAdded, setRecentlyAdded] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  useEffect(() => {
    if (recentlyAdded.size === 0) return;
    const timer = setTimeout(() => setRecentlyAdded(new Set()), 6000);
    return () => clearTimeout(timer);
  }, [recentlyAdded]);
  const applyProposal = useMutation({
    mutationFn: ({
      proposal: { reviewToken, additions },
      excluded,
    }: ProposalSelection) => {
      const pair = ({
        shiftRequirementId,
        volunteerId,
      }: ApplyAssignmentProposalBodyExcludedAdditionsItem) => ({
        shiftRequirementId,
        volunteerId,
      });
      // `excluded` keeps the proposal's order, so one set makes one key.
      const selection = excluded.map(proposalAdditionKey).join(',');
      const applicationKey =
        applicationKeys.current.get(selection) ?? randomId();
      applicationKeys.current.set(selection, applicationKey);
      return adminApi.applyAssignmentProposal(
        cycleId,
        {
          applicationKey,
          reviewToken,
          additions: additions.map(pair),
          ...(excluded.length > 0 && { excludedAdditions: excluded.map(pair) }),
        },
        { ministryId },
      );
    },
    onSuccess: ({ additions }) => {
      toast.success(m.builder_proposal_applied({ count: additions.length }));
      setRecentlyAdded(
        new Set(additions.map(({ assignmentId }) => assignmentId)),
      );
      exclusions.current = new Set();
      proposal.reset();
    },
    onSettled: refreshBoard,
  });
  const requestProposal = () => proposal.mutate(++proposalRun.current);
  const discardProposal = () => {
    applyProposal.reset();
    exclusions.current = new Set();
    proposal.reset();
  };
  const cancelProposal = () => {
    proposalRun.current += 1;
    discardProposal();
  };
  const reviewNewProposal = () => {
    applyProposal.reset();
    requestProposal();
  };
  const applyError = applyProposal.error;
  // A 4xx is a definite refusal; anything else may have committed.
  const refused =
    isAxiosError(applyError) &&
    applyError.response !== undefined &&
    applyError.response.status < 500;
  const applyState: ProposalApplyState = applyProposal.isPending
    ? { status: 'pending' }
    : !applyError
      ? { status: 'idle' }
      : refused
        ? { status: 'refused', message: requestErrorMessage(applyError) }
        : { status: 'unknown' };
  const actions = useCycleBuilderActions({
    data,
    createAssignment,
    deleteAssignment,
    reassignAssignment,
    moveAssignment,
    onAssignmentApplied: () => setSelectedVolunteerId(undefined),
  });

  const removedAssignment = pendingRemovalId
    ? data.assignments.find((assignment) => assignment.id === pendingRemovalId)
    : undefined;
  // No Volunteer: the Person deleted their account (spec #1545).
  const removedVolunteerName =
    removedAssignment?.volunteerId === null
      ? m.person_deleted_account()
      : (removedAssignment?.volunteerName ?? m.builder_ui_the_volunteer());

  const removedPlace = removedAssignment
    ? data.events
        .flatMap((event) =>
          event.eventTimeBlocks.flatMap(({ shifts }) =>
            shifts.map((shift) => ({ event, shift })),
          ),
        )
        .find(({ shift }) => shift.shiftId === removedAssignment.shiftId)
    : undefined;

  // Requests an action found no longer open, until the list is read again.
  const [staleSwapRequestIds, setStaleSwapRequestIds] = useState<
    ReadonlySet<string>
  >(new Set());
  // biome-ignore lint/correctness/useExhaustiveDependencies: a fresh list is the server's word again
  useEffect(
    () =>
      setStaleSwapRequestIds((current) => (current.size ? new Set() : current)),
    [swapRequests],
  );
  const onStale = useCallback(
    (id: string) =>
      setStaleSwapRequestIds((current) => new Set(current).add(id)),
    [],
  );
  // Server order throughout: the header's count, Ver próximo and the tags.
  const openSwapRequests = useMemo(
    () => swapRequests.filter(({ id }) => !staleSwapRequestIds.has(id)),
    [swapRequests, staleSwapRequestIds],
  );
  const openRequestByAssignment = useMemo(
    () =>
      new Map(
        openSwapRequests.map((request): [string, LeaderSwapRequest] => [
          request.assignmentId,
          request,
        ]),
      ),
    [openSwapRequests],
  );
  const onOpenSwapRequest = useCallback(
    (id: string) => onSelectSwapRequest?.(id),
    [onSelectSwapRequest],
  );
  const onCloseSwapRequest = useCallback(
    () => onSelectSwapRequest?.(undefined),
    [onSelectSwapRequest],
  );
  const selectedSwapRequest = openSwapRequests.find(
    ({ id }) => id === selectedSwapRequestId,
  );
  // A selected request that is no longer open (an alert for a resolved one, or a 409) shows its outcome.
  const outcomeId = selectedSwapRequest ? undefined : selectedSwapRequestId;
  const outcomeQuery = useQuery({
    queryKey: ['ministry-swap-request', ministryId, outcomeId],
    queryFn: () => adminApi.getMinistrySwapRequest(ministryId, outcomeId ?? ''),
    enabled: Boolean(outcomeId),
    retry: false,
  });
  const outcome = outcomeId ? outcomeQuery.data : undefined;
  const outcomeMissing = Boolean(outcomeId) && outcomeQuery.isError;
  useEffect(() => {
    if (!outcomeMissing) return;
    toast.error(m.swap_board_not_found());
    onSelectSwapRequest?.(undefined);
  }, [outcomeMissing, onSelectSwapRequest]);
  // The cell of the spot it was raised on, when that spot is on the board.
  const outcomeAnchor = outcome
    ? data.events
        .flatMap(({ eventTimeBlocks }) => eventTimeBlocks)
        .flatMap(({ shifts }) => shifts)
        .filter(({ shiftId }) => shiftId === outcome.shiftId)
        .flatMap(({ requirements }) => requirements)
        .find(
          ({ roleId, sectorId }) =>
            roleId === outcome.roleId && sectorId === outcome.sectorId,
        )?.id
    : undefined;
  const cover = useSwapRequestCoverState(selectedSwapRequestId);
  const coveringAssignmentId =
    cover.step === 'covering' ? selectedSwapRequest?.assignmentId : undefined;
  const { setCovered } = cover;
  const [sheetRail, setSheetRail] = useState<HTMLElement | null>(null);
  // Assignments whose request tag is on screen; a filtered-out one opens in the sheet.
  const [anchoredIds, setAnchoredIds] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const onAnchor = useCallback((assignmentId: string) => {
    setAnchoredIds((current) => new Set(current).add(assignmentId));
    return () =>
      setAnchoredIds((current) => {
        const next = new Set(current);
        next.delete(assignmentId);
        return next;
      });
  }, []);
  // Read through a ref: a write must not change the swap context every cell reads.
  const assignments = useRef(data.assignments);
  useLayoutEffect(() => {
    assignments.current = data.assignments;
  });
  const onCovered = useCallback(
    ({ request, volunteerId }: CoveredInput) => {
      const shiftRequirementId = assignments.current.find(
        ({ id }) => id === request.assignmentId,
      )?.shiftRequirementId;
      if (shiftRequirementId)
        setCovered({
          shiftRequirementId,
          spot: { requestId: request.id, volunteerId },
        });
    },
    [setCovered],
  );
  const outcomeOnBoard =
    outcomeAnchor !== undefined && anchoredIds.has(outcomeAnchor);
  const canResolve = !pastCycle && boardAccess.resolvesSwaps;
  const swapRequestContext = useMemo(
    () => ({
      ...cover,
      ministryId,
      canResolve,
      openRequestByAssignment,
      selectedSwapRequestId,
      coveringAssignmentId,
      onOpenSwapRequest,
      onCloseSwapRequest,
      onCovered,
      onStale,
      outcome,
      outcomeAnchor,
      outcomeOnBoard,
      sheetRail,
      setSheetRail,
      onAnchor,
    }),
    [
      cover,
      ministryId,
      canResolve,
      openRequestByAssignment,
      selectedSwapRequestId,
      coveringAssignmentId,
      onOpenSwapRequest,
      onCloseSwapRequest,
      onCovered,
      onStale,
      outcome,
      outcomeAnchor,
      outcomeOnBoard,
      sheetRail,
      onAnchor,
    ],
  );
  // While covering, the covered chip's own picker chooses who takes the spot.
  const [unavailablePick, setUnavailablePick] = useState<
    (CoverPick & { label?: string }) | null
  >(null);
  const choosePick = (pick: CoverPick) => {
    cover.setPick(pick);
    cover.setStep('confirm');
  };
  const onSelectAssignment = (input: CycleBuilderCellSelectInput) => {
    if (!coveringAssignmentId || input.assignmentId !== coveringAssignmentId)
      return actions.handleSelectAssignment(input);
    const covered = data.assignments.find(
      ({ id }) => id === coveringAssignmentId,
    );
    if (covered?.volunteerId === input.volunteerId) return;
    const eligible = data.events
      .flatMap(({ eventTimeBlocks }) => eventTimeBlocks)
      .flatMap(({ shifts }) => shifts)
      .flatMap(({ eligibleVolunteers }) => eligibleVolunteers)
      .find(({ volunteerId }) => volunteerId === input.volunteerId);
    const pick = {
      volunteerId: input.volunteerId,
      volunteerName:
        input.volunteerName ?? eligible?.volunteerName ?? input.volunteerId,
    };
    if (input.unavailable)
      setUnavailablePick({ ...pick, label: input.eventTimeBlockLabel });
    else choosePick(pick);
  };
  const selectedOnBoard = Boolean(
    selectedSwapRequest && anchoredIds.has(selectedSwapRequest.assignmentId),
  );

  // The action row's Schedule actions, in row order; one primary at its end.
  const hasPublish =
    !readOnly && publishableEvents.length > 0 && Boolean(publishAction);
  const unsentCount = data.affectedVolunteerCount ?? 0;
  // Enviar atualizações never shows on a read-only board.
  const sendableCount = readOnly ? 0 : unsentCount;
  const sendUpdatesLabel =
    unsentCount === 1
      ? m.builder_send_updates_one()
      : m.builder_send_updates({ count: unsentCount });
  const sendUpdatesButton =
    sendableCount > 0 ? (
      <Button
        type="button"
        size={compact ? 'touch' : 'sm'}
        disabled={!onSendUpdates || isSendingUpdates || actions.isSaving}
        onClick={onSendUpdates}
      >
        {isSendingUpdates ? <Spinner /> : <SendIcon />}
        {sendUpdatesLabel}
      </Button>
    ) : null;
  const scheduleActions: WorkBarAction[] = [];
  if (auditPanel)
    scheduleActions.push({
      id: 'audit',
      label: m.builder_ui_audit(),
      icon: <HistoryIcon />,
      onSelect: () => setAuditOpen(true),
    });
  if (onOpenExport)
    scheduleActions.push({
      id: 'export',
      label: m.export_open(),
      icon: <DownloadIcon />,
      onSelect: onOpenExport,
    });
  // Sugerir leaves once the Schedule is published; before asking it waits, with a reason.
  if (!proposalHidden)
    scheduleActions.push({
      id: 'proposal',
      label: proposal.isPending
        ? m.builder_proposal_loading()
        : m.builder_proposal_open(),
      icon: <WandSparklesIcon />,
      onSelect: requestProposal,
      disabled: proposal.isPending,
      pending: proposal.isPending,
      unavailableReason: proposalDisabledReason ?? undefined,
    });
  // Beside Publicar, Enviar atualizações is one more secondary action.
  if (sendableCount > 0 && hasPublish)
    scheduleActions.push({
      id: 'send-updates',
      label: sendUpdatesLabel,
      icon: <SendIcon />,
      onSelect: () => onSendUpdates?.(),
      disabled: !onSendUpdates || isSendingUpdates || actions.isSaving,
      pending: isSendingUpdates,
    });

  // Published, or past: the answers are a record.
  const answersReadOnly = pastCycle || publishableEvents.length === 0;
  const changesAnswers = !pastCycle && boardAccess.changesAvailability;
  return (
    <SwapRequestBoardProvider value={swapRequestContext}>
      <RecentlyAddedProvider value={recentlyAdded}>
        <WorkspacePage data-testid="cycle-builder">
          <p
            aria-live="polite"
            className="sr-only"
            data-testid="cycle-builder-announcer"
          >
            {actions.announcement}
          </p>
          <CycleBuilderHeader
            cycleName={cycleName}
            ministryName={ministryName}
            cycleStartDate={cycleStartDate}
            cycleEndDate={cycleEndDate}
            counts={counts}
            stage={stage}
            swapRequestAction={
              <SwapRequestNextButton
                openRequests={openSwapRequests}
                compact={compact}
              />
            }
            unsentCount={unsentCount}
            pastCycle={pastCycle}
            syncedAt={syncedAt}
            isRefreshing={isRefreshing}
          />

          <CycleBuilderWorkBar
            screenSwitch={screenSwitch}
            meterActions={
              <CycleBuilderAnswersActions
                cycleId={cycleId}
                ministryId={ministryId}
                asked={asked}
                readOnly={answersReadOnly || !changesAnswers}
                compact={compact}
                // After publishing Remind reaches who can still fill an open spot.
                remindable={changesAnswers}
              />
            }
            meters={
              <>
                <CycleBuilderAnswersMeter
                  cycleId={cycleId}
                  ministryId={ministryId}
                  asked={asked}
                  readOnly={answersReadOnly}
                />
                <StaffingMeter staffing={staffing} />
              </>
            }
            actions={scheduleActions}
            primary={hasPublish ? publishAction : sendUpdatesButton}
            compact={compact}
          />
          {exportAction}

          <CycleBuilderMatrix
            data={data}
            readOnly={readOnly}
            blockAvailability={blockAvailability}
            cycleStartDate={cycleStartDate}
            cycleEndDate={cycleEndDate}
            selectedDates={selectedDates}
            onSelectedDatesChange={onSelectedDatesChange}
            selectedVolunteerId={selectedVolunteerId}
            onSelectVolunteer={(volunteerId) =>
              setSelectedVolunteerId((current) =>
                current === volunteerId ? undefined : volunteerId,
              )
            }
            onSelectAssignment={onSelectAssignment}
            onMoveAssignment={actions.handleMove}
            onMoveRefused={actions.handleMoveRefused}
            onRemoveAssignment={setPendingRemovalId}
            failedWrites={actions.boardFailedWrites}
            onRetryFailedWrite={actions.retryFailedWrite}
            onDismissFailedWrite={actions.dismissFailedWrite}
          />

          {auditPanel ? (
            <AuditLogPanel
              open={auditOpen}
              onOpenChange={setAuditOpen}
              assignments={data.assignments}
              cycleId={cycleId}
              ministryId={ministryId}
            />
          ) : null}

          <Dialog
            open={pendingRemovalId !== null}
            onOpenChange={(open) => !open && setPendingRemovalId(null)}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle>
                  {m.builder_ui_remove_title({ name: removedVolunteerName })}
                </DialogTitle>
                <DialogDescription>
                  {removedPlace ? (
                    <span className="block font-medium text-foreground">
                      {`${removedPlace.event.title} · ${dateLabel({
                        day: churchDayOf({
                          value: removedPlace.shift.startTime,
                          timeZone: churchTimezone,
                        }),
                        locale: getLocale(),
                      })} · ${timeLabel({ instant: removedPlace.shift.startTime, timeZone: churchTimezone })} – ${timeLabel({ instant: removedPlace.shift.endTime, timeZone: churchTimezone })}`}
                    </span>
                  ) : null}
                  {m.builder_ui_remove_description()}
                  {removedPlace?.event.state === 'published' ? (
                    <span className="block">
                      {openRequestByAssignment.has(pendingRemovalId ?? '')
                        ? m.builder_ui_remove_told_now({
                            name: removedVolunteerName,
                          })
                        : m.builder_ui_remove_told_on_send({
                            name: removedVolunteerName,
                          })}
                    </span>
                  ) : null}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPendingRemovalId(null)}
                >
                  {m.builder_ui_keep()}
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={deleteAssignment.isPending}
                  onClick={() => {
                    if (!pendingRemovalId) return;
                    void actions
                      .removeAssignment({
                        assignmentId: pendingRemovalId,
                        volunteerName: removedVolunteerName,
                      })
                      .then(() => setPendingRemovalId(null));
                  }}
                >
                  {deleteAssignment.isPending ? <Spinner /> : null}
                  {deleteAssignment.isPending
                    ? m.builder_ui_removing()
                    : m.builder_ui_remove()}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {proposal.data ? (
            <AssignmentProposalPreview
              data={data}
              proposal={proposal.data}
              applyState={applyState}
              exclusions={exclusions}
              onApply={applyProposal.mutate}
              onReviewNew={reviewNewProposal}
              onDiscard={discardProposal}
            />
          ) : proposal.isPending ? (
            <ProposalLoading onCancel={cancelProposal} />
          ) : null}

          <UnavailableConfirmDialog
            open={actions.unavailable !== null}
            onOpenChange={(open) => !open && actions.setUnavailable(null)}
            volunteerName={actions.unavailable?.volunteerName ?? ''}
            volunteerMembership={actions.unavailable?.volunteerMembership}
            eventTimeBlockLabel={
              actions.unavailable?.input.eventTimeBlockLabel ??
              m.builder_ui_this_shift()
            }
            isPending={actions.isSaving}
            onConfirm={actions.confirmUnavailable}
          />

          <UnavailableConfirmDialog
            open={unavailablePick !== null}
            onOpenChange={(open) => !open && setUnavailablePick(null)}
            volunteerName={unavailablePick?.volunteerName ?? ''}
            eventTimeBlockLabel={
              unavailablePick?.label ?? m.builder_ui_this_shift()
            }
            isPending={false}
            onConfirm={() => {
              const confirmed = unavailablePick;
              setUnavailablePick(null);
              if (confirmed)
                choosePick({
                  volunteerId: confirmed.volunteerId,
                  volunteerName: confirmed.volunteerName,
                });
            }}
          />

          <SwapRequestSheet
            request={selectedSwapRequest}
            onBoard={selectedOnBoard}
          />
          <SwapRequestOutcomeSheet />
        </WorkspacePage>
      </RecentlyAddedProvider>
    </SwapRequestBoardProvider>
  );
}
