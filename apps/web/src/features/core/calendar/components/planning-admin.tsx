import { m } from '@church/i18n/messages';
import { Link, Outlet, useLocation, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { ApplyTemplatesDialog } from './planning-admin/apply-templates-dialog';
import { CycleDeleteDialog } from './planning-admin/cycle-delete-dialog';
import {
  CycleHeader,
  CycleListStats,
  PlanningTemplateLibraryStats,
} from './planning-admin/cycle-header';
import { EditCycleDialog } from './planning-admin/edit-cycle-dialog';
import { cycleIsReadOnly } from './planning-admin/planning-admin.utils';
import {
  PlanningAdminProvider,
  useCycleHeader,
  useCycleReviewCard,
  useCycleSelection,
  useIsPlanningAccessDenied,
} from './planning-admin/planning-admin-context';
import type {
  CyclesActionsProps,
  DescribeCycleInput,
  DescribePlanningIntroInput,
  PathnameInput,
  PlanningIntroContent,
} from './planning-admin.types';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  FormControlSizeProvider,
  useFormControlSize,
} from '@/components/ui/form-control-size';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import { MD_MEDIA_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { useCycleAction } from '@/shared/components/cycle-actions';
import { useModuleOff } from '@/shared/hooks/use-module-off';

const CYCLES_PATH = '/app/cycles';

function isTemplatesPath({ pathname }: PathnameInput): boolean {
  return pathname.includes('/app/event-templates');
}

function isEventCreatePath({ pathname }: PathnameInput): boolean {
  return pathname.endsWith('/events/new');
}

/** The intro speaks of the state the Cycle is in. */
function describeCycle({ state, schedulingOff }: DescribeCycleInput): string {
  if (state === 'open') return m.cycle_review_description_open();
  if (state === 'past') return m.cycle_review_description_past();
  return schedulingOff
    ? m.cycle_review_description_scheduling_off()
    : m.cycle_review_description();
}

/** A nested Event page under a Cycle, e.g. `/app/cycles/:id/events/new`. */
function isEventEditorPath({ pathname }: PathnameInput): boolean {
  return pathname.includes('/events/');
}

function isReviewingCyclePath({ pathname }: PathnameInput): boolean {
  return (
    pathname !== CYCLES_PATH &&
    pathname !== `${CYCLES_PATH}/` &&
    !isTemplatesPath({ pathname }) &&
    !isEventEditorPath({ pathname })
  );
}

function describePlanningIntro({
  pathname,
  selectedCycle,
  schedulingOff,
}: DescribePlanningIntroInput): PlanningIntroContent {
  if (isEventCreatePath({ pathname })) {
    return {
      title: m.event_editor_create_title(),
      description: m.event_editor_create_description(),
    };
  }

  if (isTemplatesPath({ pathname })) {
    return {
      title: m.nav_event_templates(),
      description: m.event_templates_description(),
    };
  }

  if (isReviewingCyclePath({ pathname }) && selectedCycle) {
    return {
      title: selectedCycle.name,
      description: describeCycle({
        state: selectedCycle.status,
        schedulingOff,
      }),
    };
  }

  return {
    title: m.cycles_title(),
    description: schedulingOff
      ? m.cycles_description_scheduling_off()
      : m.cycles_description(),
  };
}

export function PlanningAdmin() {
  return (
    <PlanningAdminProvider>
      <PlanningAdminLayout />
    </PlanningAdminProvider>
  );
}

function PlanningAdminLayout() {
  const isAccessDenied = useIsPlanningAccessDenied();
  const schedulingOff = useModuleOff({ module: 'scheduling' });
  const location = useLocation();
  const isPhone = !useMediaQuery(MD_MEDIA_QUERY);

  if (isAccessDenied) {
    return (
      <div className="space-y-5">
        <Card className="surface-panel" data-testid="planning-access-denied">
          <CardHeader>
            <CardTitle>{m.cycles_admin_only_title()}</CardTitle>
            <CardDescription>
              {m.cycles_admin_only_description()}
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  const pathname = location.pathname;
  const isTemplatesView = isTemplatesPath({ pathname });
  const isPlainListView =
    pathname === CYCLES_PATH || pathname === `${CYCLES_PATH}/`;
  const { nameAndStatus } = useCycleHeader();
  const intro = describePlanningIntro({
    pathname,
    selectedCycle: nameAndStatus,
    schedulingOff,
  });

  return (
    // Dialogs inherit it through their portals: 44px controls on a phone.
    <FormControlSizeProvider size={isPhone ? 'touch' : 'default'}>
      <WorkspacePage data-testid="planning-admin-page">
        {/* An Event's own page heads itself, with the Event's name. */}
        {isEventEditorPath({ pathname }) &&
        !isEventCreatePath({ pathname }) ? null : (
          <WorkspaceIntroPanel
            key={pathname}
            title={intro.title}
            titleTestId={
              nameAndStatus && intro.title === nameAndStatus.name
                ? 'selected-cycle-name'
                : undefined
            }
            description={intro.description}
            autoFocusTitle
            aside={
              isReviewingCyclePath({ pathname }) ? (
                <CycleHeader showName={false} />
              ) : isTemplatesView ? (
                <PlanningTemplateLibraryStats />
              ) : isPlainListView ? (
                <CycleListStats />
              ) : null
            }
          />
        )}

        {isTemplatesView ||
        isPlainListView ||
        isEventEditorPath({ pathname }) ? null : (
          <CyclesActions pathname={pathname} />
        )}

        <Outlet />
      </WorkspacePage>
    </FormControlSizeProvider>
  );
}

function CyclesActions({ pathname }: CyclesActionsProps) {
  const { selectedCycle, cycleEvents } = useCycleReviewCard();
  const { handleClearSelectedCycle } = useCycleSelection();
  const navigate = useNavigate();
  const [deleteCycleOpen, setDeleteCycleOpen] = useState(false);
  const [editCycleOpen, setEditCycleOpen] = useState(false);
  const [applyTemplatesOpen, setApplyTemplatesOpen] = useState(false);
  const isReviewingCycle = isReviewingCyclePath({ pathname });
  const linkSize = useFormControlSize();
  const ModuleCycleAction = useCycleAction();
  const canMutateCalendar =
    isReviewingCycle &&
    Boolean(selectedCycle) &&
    !cycleIsReadOnly({ cycle: selectedCycle });
  const canEditDraft = isReviewingCycle && selectedCycle?.state === 'draft';
  const canAddEvent =
    isReviewingCycle &&
    (selectedCycle?.state === 'draft' || selectedCycle?.state === 'open');

  // On a Draft "Abrir ciclo" is the one main button.
  const variant = canEditDraft ? 'outline' : 'default';

  return (
    <>
      <div
        className="flex flex-wrap items-center justify-end gap-2"
        data-testid="cycles-actions-row"
      >
        {isReviewingCycle && selectedCycle && ModuleCycleAction ? (
          <ModuleCycleAction
            name={selectedCycle.name}
            state={selectedCycle.state}
          />
        ) : null}
        {canMutateCalendar ? (
          <Button
            type="button"
            variant={variant}
            data-testid="open-apply-templates-dialog-button"
            onClick={() => setApplyTemplatesOpen(true)}
          >
            {m.cycles_apply_button()}
          </Button>
        ) : null}
        {canAddEvent && selectedCycle ? (
          <Link
            to="/app/cycles/$cycleId/events/new"
            params={{ cycleId: selectedCycle.id }}
            data-testid="add-event-link"
            className={buttonVariants({ variant, size: linkSize })}
          >
            {m.cycles_add_event_button()}
          </Link>
        ) : null}
        {canEditDraft ? (
          <Button
            type="button"
            variant="outline"
            data-testid="edit-cycle-button"
            onClick={() => setEditCycleOpen(true)}
          >
            {m.cycles_edit_button()}
          </Button>
        ) : null}
        {canEditDraft ? (
          <Button
            type="button"
            variant="outline"
            data-testid="delete-cycle-button"
            onClick={() => setDeleteCycleOpen(true)}
          >
            {m.cycles_delete_button()}
          </Button>
        ) : null}
      </div>

      {canEditDraft && selectedCycle ? (
        <EditCycleDialog
          open={editCycleOpen}
          onOpenChange={setEditCycleOpen}
          cycle={{
            id: selectedCycle.id,
            name: selectedCycle.name,
            // The picker edits CalendarDays; the bound's day is its prefix.
            startDate: selectedCycle.startDate.slice(0, 10),
            endDate: selectedCycle.endDate.slice(0, 10),
          }}
        />
      ) : null}

      {canEditDraft && deleteCycleOpen && selectedCycle ? (
        <CycleDeleteDialog
          cycleId={selectedCycle.id}
          cycleName={selectedCycle.name}
          eventCount={cycleEvents.length}
          onClose={() => setDeleteCycleOpen(false)}
          onDeleted={async () => {
            setDeleteCycleOpen(false);
            await navigate({ to: CYCLES_PATH });
            handleClearSelectedCycle();
          }}
        />
      ) : null}

      {isReviewingCycle && selectedCycle ? (
        <ApplyTemplatesDialog
          open={applyTemplatesOpen}
          onOpenChange={setApplyTemplatesOpen}
          cycleId={selectedCycle.id}
          selectedCycleName={selectedCycle.name}
        />
      ) : null}
    </>
  );
}
