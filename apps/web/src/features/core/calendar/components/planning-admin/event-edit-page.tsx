import { m } from '@church/i18n/messages';
import { EventCancelDialog } from './event-cancel-dialog';
import { EventDeleteButton } from './event-delete-button';
import { EventDetailsForm } from './event-details-form';
import type {
  EditsOpenDetailsInput,
  EventEditFormProps,
  EventEditPageProps,
  FindGraphInput,
  IsReadOnlyInput,
} from './event-edit-page.types';
import { EventEditorForm } from './event-editor-form';
import {
  BackToCycle,
  CancelToCycle,
  EventEditorPage,
} from './event-editor-page';
import { canCancelEvent } from './planning-admin.utils';
import { useEditEvent } from './use-edit-event';
import { useModuleOff } from '@/shared/hooks/use-module-off';
import { useTimezone } from '@/shared/hooks/use-timezone';

export type { EventEditPageProps } from './event-edit-page.types';

/**
 * Edits one Draft Event (or an Open Event's details), selected by route id from its Cycle's detail, so a
 * direct visit or refresh works; an Event outside this Cycle is not found.
 */
export function EventEditPage({ cycleId, eventId }: EventEditPageProps) {
  const schedulingOff = useModuleOff({ module: 'scheduling' });
  return (
    <EventEditorPage
      cycleId={cycleId}
      testId="event-edit"
      title={({ events }) =>
        findGraph({ events, eventId })?.event.title ??
        m.event_editor_edit_title()
      }
      // The Draft copy invites time and block changes an Open Event refuses.
      description={({ cycle, events }) => {
        const graph = findGraph({ events, eventId });
        if (editsOpenDetails({ cycle, graph })) {
          return schedulingOff
            ? m.event_details_description_scheduling_off()
            : m.event_details_description();
        }
        return graph && !isReadOnly({ cycle, graph })
          ? m.event_editor_edit_description()
          : null;
      }}
    >
      {({ cycle, events }) => {
        const graph = findGraph({ events, eventId });
        if (!graph) {
          return (
            <div
              className="flex flex-col items-start gap-3"
              data-testid="event-edit-event-not-found"
            >
              <p className="text-muted-foreground text-sm">
                {m.event_editor_event_not_found()}
              </p>
              <BackToCycle cycleId={cycleId} />
            </div>
          );
        }
        if (editsOpenDetails({ cycle, graph })) {
          const { status: eventStatus, start, title } = graph.event;
          const { state: cycleState } = cycle;
          return (
            <EventDetailsForm
              cycleId={cycleId}
              graph={graph}
              actions={
                canCancelEvent({ cycleState, eventStatus, start }) ? (
                  <EventCancelDialog
                    cycleId={cycleId}
                    eventId={eventId}
                    title={title}
                  />
                ) : null
              }
            />
          );
        }
        if (isReadOnly({ cycle, graph })) {
          return (
            <div
              className="flex flex-col items-start gap-3"
              data-testid="event-edit-not-draft"
            >
              <p className="text-muted-foreground text-sm">
                {graph.event.status === 'cancelled'
                  ? m.event_editor_event_cancelled()
                  : m.event_editor_edit_not_draft()}
              </p>
              <BackToCycle cycleId={cycleId} />
            </div>
          );
        }
        return <EventEditForm cycleId={cycleId} cycle={cycle} graph={graph} />;
      }}
    </EventEditorPage>
  );
}

function EventEditForm({ cycleId, cycle, graph }: EventEditFormProps) {
  const { churchTimezone } = useTimezone();
  const editor = useEditEvent({
    cycleId,
    cycle,
    graph,
    timeZone: churchTimezone,
  });

  return (
    <EventEditorForm
      {...editor}
      actions={
        <>
          <CancelToCycle cycleId={cycleId} />
          <EventDeleteButton
            cycleId={cycleId}
            eventId={graph.event.id}
            title={graph.event.title}
          />
        </>
      }
    />
  );
}

function findGraph({ events, eventId }: FindGraphInput) {
  return events.find(({ event }) => event.id === eventId);
}

/** An Open Cycle's scheduled Event edits its details only. */
function editsOpenDetails({ cycle, graph }: EditsOpenDetailsInput) {
  return cycle.state === 'open' && graph?.event.status === 'scheduled';
}

/** Neither a Draft Event of a Draft Cycle nor an Open Event's details. */
function isReadOnly({ cycle, graph }: IsReadOnlyInput) {
  const isDraft = cycle.state === 'draft' && graph.event.status === 'draft';
  return !isDraft && !editsOpenDetails({ cycle, graph });
}
