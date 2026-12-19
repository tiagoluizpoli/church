import { m } from '@church/i18n/messages';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { toast } from 'sonner';
import { announceStateConflict } from './announce-state-conflict';
import { EventBlockPublicFields } from './event-block-public-fields';
import type {
  EventDetailsFormProps,
  UpdateBlockInput,
} from './event-details-form.types';
import { editEventForm, toEventSaveRefusal } from './event-editor.utils';
import { CancelToCycle } from './event-editor-page';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { useModuleOff } from '@/shared/hooks/use-module-off';
import { adminApi } from '@/utils/api-instances';

export type { EventDetailsFormProps } from './event-details-form.types';

function updateBlock({ blocks, key, patch }: UpdateBlockInput) {
  return blocks.map((block) =>
    block.key === key ? { ...block, ...patch } : block,
  );
}

/** Open-state title/location correction; no graph change, no Notification. */
export function EventDetailsForm({ cycleId, graph }: EventDetailsFormProps) {
  const {
    event: { id: eventId, title: savedTitle, location: savedLocation },
  } = graph;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [title, setTitle] = useState(savedTitle);
  const [location, setLocation] = useState(savedLocation ?? '');
  const [blocks, setBlocks] = useState(() => editEventForm({ graph }).blocks);
  const { access } = useCallerCapabilities();
  const schedulingOff = useModuleOff({ module: 'scheduling' });
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  // Público and place are sent only by who may change the Church's Events.
  const changesEvents = access.can({
    permission: 'core:calendar.change',
    record: { churchId },
  });
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () => {
      // Started blocks are locked: only the others may carry a change.
      const eventTimeBlocks = changesEvents
        ? blocks
            .filter(({ id, locked }) => id && !locked)
            .map(({ id = '', isPublic, place, placeAddressId }) => ({
              id,
              isPublic,
              place: place.trim(),
              placeAddressId,
            }))
        : undefined;
      const details = {
        title: title.trim(),
        location: location.trim(),
        eventTimeBlocks,
      };
      return adminApi.updatePlanningEventDetails(cycleId, eventId, details);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['cycle-details', cycleId] }),
        queryClient.invalidateQueries({ queryKey: ['cycles'] }),
      ]);
      const updated = m.event_details_updated_toast();
      toast.success(updated);
      await navigate({
        to: '/app/cycles/$cycleId',
        params: { cycleId },
        search: { eventId },
      });
    },
    onError: async (failure) => {
      const refusal = toEventSaveRefusal({ error: failure });
      setError(refusal.message);
      if (refusal.stateConflict) {
        announceStateConflict({ error: failure });
        await queryClient.invalidateQueries({
          queryKey: ['cycle-details', cycleId],
        });
      }
    },
  });

  const canSave = title.trim() !== '' && !mutation.isPending;

  return (
    <form
      className="space-y-4"
      data-testid="event-details-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSave) mutation.mutate();
      }}
    >
      <p className="text-muted-foreground text-sm">
        {schedulingOff
          ? m.event_details_description_scheduling_off()
          : m.event_details_description()}
      </p>
      <div className="space-y-1">
        <Label htmlFor="event-title">{m.event_editor_title_label()}</Label>
        <Input
          id="event-title"
          value={title}
          onChange={(event) => {
            setError(null);
            setTitle(event.target.value);
          }}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="event-location">
          {m.event_editor_location_label()}
        </Label>
        <Input
          id="event-location"
          value={location}
          onChange={(event) => {
            setError(null);
            setLocation(event.target.value);
          }}
        />
      </div>
      {blocks.map((block) => (
        <fieldset
          key={block.key}
          className="surface-subtle workspace-panel space-y-2"
          data-testid="event-details-block"
        >
          <legend className="font-medium text-sm">{block.label}</legend>
          <EventBlockPublicFields
            idPrefix={block.key}
            isPublic={block.isPublic}
            place={block.place}
            placeAddressId={block.placeAddressId}
            locked={block.locked}
            onIsPublicChange={(value) =>
              setBlocks(
                updateBlock({
                  blocks,
                  key: block.key,
                  patch: { isPublic: value },
                }),
              )
            }
            onPlaceChange={(value) =>
              setBlocks(
                updateBlock({
                  blocks,
                  key: block.key,
                  patch: value,
                }),
              )
            }
          />
        </fieldset>
      ))}
      {error ? (
        <p
          className="text-destructive text-sm"
          role="alert"
          data-testid="event-form-error"
        >
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!canSave}>
          {mutation.isPending ? <Spinner /> : null}
          {mutation.isPending
            ? m.event_editor_saving()
            : m.event_details_submit()}
        </Button>
        <CancelToCycle cycleId={cycleId} />
      </div>
    </form>
  );
}
