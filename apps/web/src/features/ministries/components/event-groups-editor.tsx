import { m } from '@church/i18n/messages';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useBlocker } from '@tanstack/react-router';
import { ArrowDownIcon, ArrowUpIcon, Trash2Icon, XIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import type {
  CatchAllCardProps,
  DraftGroup,
  EventGroupsEditorProps,
  EventGroupsFormProps,
  GroupCardProps,
  GroupChange,
  GroupMove,
  Mode,
  TemplateAddition,
} from './event-groups-editor.types';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  FormControlSizeProvider,
  useFormControlSize,
} from '@/components/ui/form-control-size';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Pending } from '@/components/ui/pending';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import {
  eventGroupsQueryKey,
  useEventGroups,
} from '@/features/ministries/ministry-queries';
import { RetryAlert } from '@/features/scheduling/components/planning-admin/retry-alert';
import { useMediaQuery } from '@/hooks/use-media-query';
import type { GetEventGroups200 } from '@/infrastructure/api/churchAPI.schemas';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { adminApi } from '@/utils/api-instances';

/**
 * The Ministry's "Grupos de eventos" tab (#1247): one plain list, or named
 * groups of EventTemplates with the catch-all fixed last. Saved whole.
 */
export function EventGroupsEditor({
  ministryId,
  cycleId,
}: EventGroupsEditorProps) {
  const query = useEventGroups({ ministryId });
  const isMobile = useMediaQuery('(max-width: 767px)');
  const back = cycleId ? (
    <Link
      to="/app/schedules/$ministryId/$cycleId/assign"
      params={{ ministryId, cycleId }}
      search={{ export: true }}
      // A 44px hit area on a phone without a taller header row.
      className="relative text-primary text-sm underline underline-offset-2 after:absolute after:inset-x-0 after:-inset-y-3 after:content-['']"
    >
      {m.event_groups_back_to_schedule()}
    </Link>
  ) : null;
  if (query.isPending) {
    return (
      <Pending label={m.event_groups_loading()} className="space-y-3">
        <Skeleton className="h-8 w-full max-w-96" />
        <Skeleton className="h-24 w-full" />
      </Pending>
    );
  }
  if (query.isError) {
    return (
      <RetryAlert
        message={m.event_groups_load_failed()}
        testId="event-groups-load-error"
        onRetry={() => query.refetch()}
      />
    );
  }
  return (
    <section className="surface-panel space-y-4 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h2 className="font-semibold text-lg">
          {m.ministry_tab_event_groups()}
        </h2>
        {back}
      </div>
      {/* 44px fields and buttons on a phone, the house density on a computer. */}
      <FormControlSizeProvider size={isMobile ? 'touch' : 'default'}>
        <EventGroupsForm ministryId={ministryId} saved={query.data} />
      </FormControlSizeProvider>
    </section>
  );
}

function EventGroupsForm({ ministryId, saved }: EventGroupsFormProps) {
  const queryClient = useQueryClient();
  const churchId = useCallerCapabilitiesScope()?.churchId;
  const [mode, setMode] = useState<Mode>(savedMode(saved));
  const [groups, setGroups] = useState<DraftGroup[]>(() => savedGroups(saved));
  const [catchAllName, setCatchAllName] = useState(saved.catchAllName ?? '');
  const [nameMissing, setNameMissing] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  // The saved data the draft was last compared with; a refetch can replace it.
  const [baseline, setBaseline] = useState(saved);
  const draft = (current: typeof groups) =>
    JSON.stringify(
      current.map(({ name, templateIds }) => ({
        name: name.trim(),
        templateIds,
      })),
    );
  const dirty =
    mode !== savedMode(baseline) ||
    catchAllName.trim() !== (baseline.catchAllName ?? '') ||
    (mode === 'split' && draft(groups) !== draft(savedGroups(baseline)));
  if (saved !== baseline) {
    // Newer saved data, e.g. after a deleted EventTemplate (#1593): take it
    // whole when nothing is edited, else drop only templates that are gone.
    setBaseline(saved);
    if (dirty) {
      const kept = new Set(saved.templates.map((template) => template.id));
      setGroups(
        groups.map((group) => ({
          ...group,
          templateIds: group.templateIds.filter((id) => kept.has(id)),
        })),
      );
    } else {
      setMode(savedMode(saved));
      setGroups(savedGroups(saved));
      setCatchAllName(saved.catchAllName ?? '');
    }
  }
  // A split whose groups are all empty saves as one plain list.
  const savedAs: Mode =
    mode === 'split' && groups.every((group) => group.templateIds.length === 0)
      ? 'single'
      : mode;
  const templateById = new Map(
    saved.templates.map((template) => [template.id, template]),
  );

  const save = useMutation({
    mutationFn: () =>
      adminApi.saveEventGroups(ministryId, {
        groups:
          savedAs === 'single'
            ? []
            : groups.map((group) => ({
                name: group.name.trim(),
                templateIds: group.templateIds,
              })),
        catchAllName: catchAllName.trim() || null,
      }),
    onSuccess: (data) => {
      setMode(savedMode(data));
      queryClient.setQueryData(
        eventGroupsQueryKey({ churchId, ministryId }),
        data,
      );
      toast.success(m.event_groups_saved());
    },
    onError: () => toast.error(m.event_groups_save_failed()),
  });

  // Any way off the tab (back link, another tab, browser Back) asks first.
  const blocker = useBlocker({
    shouldBlockFn: () => dirty || save.isPending,
    enableBeforeUnload: () => dirty || save.isPending,
    withResolver: true,
  });

  function addGroup() {
    setGroups((current) => [
      ...current,
      {
        key: Math.max(-1, ...current.map((group) => group.key)) + 1,
        name: m.event_groups_new_group_name(),
        templateIds: [],
      },
    ]);
  }

  function changeMode(next: Mode) {
    setMode(next);
    if (next === 'split' && groups.length === 0) addGroup();
  }

  function update({ key, change }: GroupChange) {
    setGroups((current) =>
      current.map((group) => (group.key === key ? change(group) : group)),
    );
  }

  /** Adds the template to this group, taking it out of the one it was in. */
  function addTemplate({ key, templateId }: TemplateAddition) {
    setGroups((current) =>
      current.map((group) => ({
        ...group,
        templateIds:
          group.key === key
            ? [...group.templateIds, templateId]
            : group.templateIds.filter((id) => id !== templateId),
      })),
    );
  }

  function move({ index, by }: GroupMove) {
    setGroups((current) => {
      const next = [...current];
      const [group] = next.splice(index, 1);
      if (group) next.splice(index + by, 0, group);
      return next;
    });
  }

  function submit() {
    const unnamed =
      savedAs === 'split' && groups.some((group) => group.name.trim() === '');
    setNameMissing(unnamed);
    if (unnamed) return;
    // Going back to one list deletes the saved groups: confirm it first.
    if (savedAs === 'single' && saved.groups.length > 0) setConfirmClear(true);
    else save.mutate();
  }

  return (
    <div className="space-y-5">
      <p className="text-muted-foreground text-sm">{m.event_groups_intro()}</p>
      <RadioGroup
        aria-label={m.event_groups_mode_label()}
        value={mode}
        onValueChange={(next) => changeMode(next as Mode)}
        className="gap-2"
      >
        {(['single', 'split'] as const).map((option) => (
          <div key={option} className="flex items-start gap-3">
            <RadioGroupItem
              value={option}
              id={`event-groups-mode-${option}`}
              aria-describedby={`event-groups-mode-${option}-hint`}
              className="mt-0.5"
            />
            <div className="space-y-0.5">
              <Label
                htmlFor={`event-groups-mode-${option}`}
                className="font-medium text-sm"
              >
                {option === 'single'
                  ? m.event_groups_mode_single()
                  : m.event_groups_mode_split()}
              </Label>
              <p
                id={`event-groups-mode-${option}-hint`}
                className="text-muted-foreground text-xs"
              >
                {option === 'single'
                  ? m.event_groups_mode_single_hint()
                  : m.event_groups_mode_split_hint()}
              </p>
            </div>
          </div>
        ))}
      </RadioGroup>

      {mode === 'split' ? (
        <div className="space-y-3">
          {groups.map((group, index) => (
            <GroupCard
              key={group.key}
              group={group}
              first={index === 0}
              last={index === groups.length - 1}
              groups={groups}
              templates={saved.templates}
              templateById={templateById}
              onRename={(name) =>
                update({ key: group.key, change: (g) => ({ ...g, name }) })
              }
              onAddTemplate={(templateId) =>
                addTemplate({ key: group.key, templateId })
              }
              onRemoveTemplate={(templateId) =>
                update({
                  key: group.key,
                  change: (g) => ({
                    ...g,
                    templateIds: g.templateIds.filter(
                      (id) => id !== templateId,
                    ),
                  }),
                })
              }
              onMoveUp={() => move({ index, by: -1 })}
              onMoveDown={() => move({ index, by: 1 })}
              onDelete={() =>
                setGroups((current) =>
                  current.filter((g) => g.key !== group.key),
                )
              }
            />
          ))}
          <Button type="button" variant="outline" onClick={addGroup}>
            {m.event_groups_add_group()}
          </Button>
          <CatchAllCard name={catchAllName} onRename={setCatchAllName} />
        </div>
      ) : null}

      {nameMissing ? (
        <p role="alert" className="text-destructive text-sm">
          {m.event_groups_name_required()}
        </p>
      ) : null}
      <Button type="button" disabled={save.isPending} onClick={submit}>
        {save.isPending ? <Spinner /> : null}
        {m.event_groups_save()}
      </Button>
      <AlertDialog open={confirmClear} onOpenChange={setConfirmClear}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{m.event_groups_clear_title()}</AlertDialogTitle>
            <AlertDialogDescription>
              {m.event_groups_clear_description()}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{m.event_groups_leave_stay()}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setConfirmClear(false);
                save.mutate();
              }}
            >
              {m.event_groups_clear_confirm()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={blocker.status === 'blocked'}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{m.event_groups_leave_title()}</AlertDialogTitle>
            <AlertDialogDescription>
              {m.event_groups_leave_description()}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => blocker.reset?.()}>
              {m.event_groups_leave_stay()}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={save.isPending}
              onClick={() => blocker.proceed?.()}
            >
              {m.event_groups_leave_confirm()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function savedMode(saved: GetEventGroups200): Mode {
  return saved.groups.length > 0 ? 'split' : 'single';
}

function savedGroups(saved: GetEventGroups200): DraftGroup[] {
  return saved.groups.map((group, key) => ({
    key,
    name: group.name,
    templateIds: group.templates.map((template) => template.id),
  }));
}

function GroupCard({
  group,
  first,
  last,
  groups,
  templates,
  templateById,
  onRename,
  onAddTemplate,
  onRemoveTemplate,
  onMoveUp,
  onMoveDown,
  onDelete,
}: GroupCardProps) {
  const nameId = useId();
  const choices = templates.filter(
    (template) => !group.templateIds.includes(template.id),
  );
  const ownerOf = (templateId: string) =>
    groups.find((other) => other.templateIds.includes(templateId));
  const label = group.name;
  const iconSize = useFormControlSize() === 'touch' ? 'icon-touch' : 'icon';
  return (
    <fieldset
      aria-label={label}
      className="surface-subtle radius-surface min-w-0 space-y-3 p-3"
    >
      <div className="flex items-end gap-2">
        <div className="flex-1 space-y-1">
          <Label htmlFor={nameId}>{m.event_groups_group_name_label()}</Label>
          <Input
            id={nameId}
            value={group.name}
            onChange={(event) => onRename(event.target.value)}
            maxLength={255}
          />
        </div>
        <Button
          type="button"
          variant="ghost"
          size={iconSize}
          disabled={first}
          aria-label={m.event_groups_move_up({ group: label })}
          onClick={onMoveUp}
        >
          <ArrowUpIcon />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size={iconSize}
          disabled={last}
          aria-label={m.event_groups_move_down({ group: label })}
          onClick={onMoveDown}
        >
          <ArrowDownIcon />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size={iconSize}
          aria-label={m.event_groups_delete_group({ group: label })}
          onClick={onDelete}
        >
          <Trash2Icon />
        </Button>
      </div>
      {group.templateIds.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {m.event_groups_no_templates()}
        </p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {group.templateIds.map((templateId) => {
            const name = templateById.get(templateId)?.name ?? '';
            return (
              <li
                key={templateId}
                className="radius-control flex items-center gap-1 border border-border bg-background py-0.5 ps-3 pe-1 text-sm"
              >
                {name}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  // A 44px hit area on a phone without a taller chip.
                  className="relative after:absolute after:-inset-2.5 after:content-['']"
                  aria-label={m.event_groups_remove_template({
                    template: name,
                    group: label,
                  })}
                  onClick={() => onRemoveTemplate(templateId)}
                >
                  <XIcon />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <Select
        value={null}
        disabled={choices.length === 0}
        onValueChange={(templateId) => {
          if (typeof templateId === 'string') onAddTemplate(templateId);
        }}
      >
        <SelectTrigger
          aria-label={m.event_groups_add_template()}
          className="w-full md:w-72"
        >
          <SelectValue placeholder={m.event_groups_add_template()} />
        </SelectTrigger>
        {/* Below the trigger: lined up on the last pick, which the list just
            dropped, the menu would open off screen. */}
        <SelectContent>
          {choices.map((template) => {
            const owner = ownerOf(template.id);
            return (
              <SelectItem key={template.id} value={template.id}>
                {owner
                  ? m.event_groups_template_moves({
                      template: template.name,
                      group: owner.name,
                    })
                  : template.name}
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>
    </fieldset>
  );
}

/** Every Event no group holds; always last, renamable, never deleted. */
function CatchAllCard({ name, onRename }: CatchAllCardProps) {
  const nameId = useId();
  return (
    <fieldset
      aria-label={m.event_groups_catch_all_title()}
      className="radius-surface min-w-0 space-y-2 border border-border border-dashed p-3"
    >
      <h3 className="font-medium text-sm">
        {m.event_groups_catch_all_title()}
      </h3>
      <p className="text-muted-foreground text-sm">
        {m.event_groups_catch_all_hint()}
      </p>
      <div className="space-y-1">
        <Label htmlFor={nameId}>{m.event_groups_catch_all_name_label()}</Label>
        <Input
          id={nameId}
          value={name}
          placeholder={m.export_catch_all_default()}
          onChange={(event) => onRename(event.target.value)}
          maxLength={255}
        />
      </div>
    </fieldset>
  );
}
