import { m } from '@church/i18n/messages';
import { Children, useId } from 'react';
import './ministry-place-fields.css';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Pending } from '@/components/ui/pending';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { MinistrySelect } from '@/shared/components/ministry-select';
import { useModuleOff } from '@/shared/hooks/use-module-off';
import type {
  LevelChoiceProps,
  LevelHintInput,
  MinistryFieldProps,
  MinistryPlaceFieldsProps,
  MinistryPlaceLevel,
  RoleFieldProps,
} from '@/shared/ministry-membership/ministry-place-fields.types';
import { useMinistryRoles } from '@/shared/queries/role-queries';

const LEVELS = ['volunteer', 'leader'] as const;

function levelLabel(level: MinistryPlaceLevel): string {
  return level === 'leader'
    ? m.ministry_access_level_leader()
    : m.ministry_access_level_volunteer();
}

function levelHint({ level, schedulingOff }: LevelHintInput): string {
  if (schedulingOff) {
    return level === 'leader'
      ? m.ministry_add_member_leader_hint_scheduling_off()
      : m.ministry_add_member_volunteer_hint_scheduling_off();
  }
  return level === 'leader'
    ? m.ministry_add_member_leader_hint()
    : m.ministry_add_member_volunteer_hint();
}

function MinistryField({ ministryId, ministry }: MinistryFieldProps) {
  const id = useId();
  const only = ministry.fixed ? ministry.options[0] : undefined;
  if (only) {
    return (
      <div className="space-y-2">
        <p className="place-field-head flex items-center font-medium text-sm">
          {ministry.label}
        </p>
        {/* As tall as the select it stands for, so it lines up with the Roles. */}
        <p className="flex min-h-11 items-center text-sm md:min-h-9">
          {only.name}
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <Label
        id={`${id}-label`}
        className="place-field-head font-medium text-sm"
      >
        {ministry.label}
      </Label>
      <MinistrySelect
        className="min-h-11 w-full md:min-h-9"
        aria-labelledby={`${id}-label`}
        aria-invalid={ministry.error ? true : undefined}
        aria-describedby={ministry.error ? `${id}-error` : undefined}
        ministries={ministry.options}
        value={ministryId || undefined}
        placeholder={ministry.placeholder}
        onValueChange={(value) => {
          if (value !== ministryId) ministry.onChange(value);
        }}
      />
      {ministry.error ? (
        <p id={`${id}-error`} className="text-destructive text-xs">
          {ministry.error}
        </p>
      ) : null}
    </div>
  );
}

/** Level as two described options, so "Líder do ministério" never reads as a Role called "Líder". */
function LevelChoice({ value, onChange }: LevelChoiceProps) {
  const id = useId();
  const schedulingOff = useModuleOff({ module: 'scheduling' });
  return (
    <fieldset className="place-levels space-y-2">
      <legend className="mb-2 font-medium text-sm">
        {m.ministry_members_column_level()}
      </legend>
      <RadioGroup
        value={value}
        onValueChange={(next) => {
          const level = LEVELS.find((option) => option === next);
          if (level) onChange(level);
        }}
        className="place-level-options"
      >
        {LEVELS.map((level) => (
          <Label
            key={level}
            className="place-level flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal"
          >
            <RadioGroupItem
              value={level}
              className="mt-0.5"
              aria-labelledby={`${id}-${level}-name`}
              aria-describedby={`${id}-${level}-hint`}
            />
            <span className="space-y-0.5">
              <span id={`${id}-${level}-name`} className="block font-medium">
                {levelLabel(level)}
              </span>
              <span
                id={`${id}-${level}-hint`}
                className="block text-muted-foreground text-xs leading-snug"
              >
                {levelHint({ level, schedulingOff })}
              </span>
            </span>
          </Label>
        ))}
      </RadioGroup>
    </fieldset>
  );
}

/** The Ministry's active Roles, plus any archived one still held, as checkable chips with one rule line. */
function RoleField({ ministryId, roles, legend, optional }: RoleFieldProps) {
  const id = useId();
  const rolesQuery = useMinistryRoles({ ministryId });
  const active = rolesQuery.data?.roles ?? [];
  const heldArchived = roles.heldArchived ?? [];
  const hintId = roles.hintId ?? `${id}-hint`;
  const errorId = `${id}-error`;
  const activeIds = new Set(active.map((role) => role.id));
  const shown = [
    ...active.map((role) => ({ ...role, archived: false })),
    ...heldArchived
      .filter((role) => !activeIds.has(role.id))
      .map((role) => ({ ...role, archived: true })),
  ];
  const toggle = (roleId: string) =>
    roles.onChange(
      roles.value.includes(roleId)
        ? roles.value.filter((held) => held !== roleId)
        : [...roles.value, roleId],
    );
  // Every active Role joins; what is already checked, archived or not, stays.
  const selectAll = () =>
    roles.onChange([
      ...new Set([...roles.value, ...active.map((role) => role.id)]),
    ]);

  return (
    <fieldset
      className="space-y-2"
      aria-labelledby={`${id}-legend`}
      aria-describedby={roles.error ? `${hintId} ${errorId}` : hintId}
      aria-invalid={roles.error ? true : undefined}
    >
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
        <span id={`${id}-legend`} className="font-medium text-sm">
          {legend}
          {optional ? (
            <span className="font-normal text-muted-foreground">
              {' '}
              {m.ministry_add_member_roles_optional()}
            </span>
          ) : null}
        </span>
        {active.length > 1 ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="min-h-11 md:min-h-0"
            onClick={selectAll}
          >
            {m.invitations_invite_select_all()}
          </Button>
        ) : null}
      </div>
      {rolesQuery.isPending ? (
        // Chip-high, so the chips land without a jump and "no Roles" never flashes.
        <Pending
          label={m.invitations_invite_roles_loading()}
          className="flex gap-2"
        >
          <Skeleton className="h-11 w-20 rounded-full md:h-9" />
          <Skeleton className="h-11 w-20 rounded-full md:h-9" />
        </Pending>
      ) : rolesQuery.isError ? (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center gap-3">
            <span>{m.invitations_invite_options_failed()}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => rolesQuery.refetch()}
            >
              {m.invitations_retry()}
            </Button>
          </AlertDescription>
        </Alert>
      ) : shown.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {m.ministry_add_member_no_roles()}
          {roles.emptyAction ? <> {roles.emptyAction}</> : null}
        </p>
      ) : (
        <ul className="place-role-list flex flex-wrap gap-2">
          {shown.map((role) => {
            const checked = roles.value.includes(role.id);
            return (
              <li key={role.id}>
                <Label
                  htmlFor={`${id}-role-${role.id}`}
                  className={cn(
                    'place-role flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-3.5 font-normal md:min-h-9',
                    role.archived && 'text-muted-foreground',
                  )}
                >
                  <Checkbox
                    id={`${id}-role-${role.id}`}
                    checked={checked}
                    onCheckedChange={() => toggle(role.id)}
                  />
                  {role.archived
                    ? `${role.name} · ${m.people_role_archived()}`
                    : role.name}
                </Label>
              </li>
            );
          })}
        </ul>
      )}
      <p id={hintId} className="text-muted-foreground text-xs">
        {optional
          ? m.ministry_add_member_leader_roles_optional()
          : m.ministry_add_member_role_required()}
      </p>
      {roles.error ? (
        <p id={errorId} className="text-destructive text-sm">
          {roles.error}
        </p>
      ) : null}
    </fieldset>
  );
}

/**
 * A person's place in a Ministry: which Ministry, at what level, with which Roles.
 * Every surface that sets it (invite, add, edit Roles) shows these same fields,
 * leaving out what its context already fixes.
 */
export function MinistryPlaceFields({
  ministryId,
  ministry,
  level,
  roles,
  children,
}: MinistryPlaceFieldsProps) {
  const schedulingOff = useModuleOff({ module: 'scheduling' });
  const legend = schedulingOff
    ? m.ministry_add_member_roles_legend_scheduling_off()
    : m.ministry_add_member_roles_legend();
  const placement =
    ministry || level.mode !== 'held' ? (
      <div className="place-fields-placement space-y-5">
        {ministry ? (
          <MinistryField ministryId={ministryId} ministry={ministry} />
        ) : null}
        {level.mode === 'choose' ? (
          <LevelChoice value={level.value} onChange={level.onChange} />
        ) : level.mode === 'announce' ? (
          <p className="font-medium text-sm">
            {level.value === 'leader'
              ? m.ministry_access_level_leader()
              : m.ministry_add_member_as_volunteer()}
          </p>
        ) : null}
      </div>
    ) : null;
  // A wide column puts where and how beside the Roles (`.place-fields-split`), so a dialog stays landscape.
  return (
    <div className="place-fields">
      <div className={cn('space-y-5', placement && 'place-fields-split')}>
        {placement}
        {ministryId ? (
          <RoleField
            ministryId={ministryId}
            roles={roles}
            legend={legend}
            optional={level.value === 'leader'}
          />
        ) : (
          <fieldset className="space-y-2">
            <legend className="place-field-head mb-2 flex items-center font-medium text-sm">
              {legend}
            </legend>
            <p className="rounded-lg border border-dashed p-4 text-center text-muted-foreground text-sm">
              {m.people_add_to_ministry_pick_ministry()}
            </p>
          </fieldset>
        )}
        {Children.toArray(children).length > 0 ? (
          <div className="place-fields-after space-y-5">{children}</div>
        ) : null}
      </div>
    </div>
  );
}
