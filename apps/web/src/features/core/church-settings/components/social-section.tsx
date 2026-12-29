import {
  detectSocialNetwork,
  SOCIAL_NETWORK_KEYS,
  SOCIAL_NETWORKS,
  type SocialNetwork,
} from '@church/domain-rules/social-networks';
import { m } from '@church/i18n/messages';
import {
  ArrowDown,
  ArrowUp,
  Link2,
  Pencil,
  Plus,
  Trash2,
  Type,
} from 'lucide-react';
import * as React from 'react';
import type {
  AddMenuProps,
  DetectedNetworkInput,
  FieldErrors,
  MoveInput,
  NetworkLabelProps,
  RowErrorsInput,
  SocialLinkDialogProps,
  SocialSectionProps,
  SwitchNetworkInput,
} from './social-section.types';
import { IconInputField } from '@/components/icon-input-field';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { networkIcon } from '@/components/social-network-icons';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { SocialLinkDraft } from '@/features/core/church-settings/church-settings-form.types';
import { GroupField } from '@/features/core/church-settings/components/group-field';
import { useControlSizes } from '@/shared/hooks/use-control-sizes';

const NEW_LINK_KEY = 'draft';

/** The network a typed URL belongs to, or `null` while it is empty, unfinished or refused; the row's selector shows this and nothing else. */
export function detectedNetwork({
  url,
}: DetectedNetworkInput): SocialNetwork | null {
  const detection = detectSocialNetwork({ url });
  return 'network' in detection ? detection.network : null;
}

/** The link once a network is picked on its row: an empty or untouched link takes the network's address start, a handle typed after the current start moves to the new one, and anything else stays as typed. */
export function switchNetwork({ url, to }: SwitchNetworkInput): string {
  const typed = url.trim();
  const starts = SOCIAL_NETWORK_KEYS.map((key) => SOCIAL_NETWORKS[key].prefix);
  if (typed === '' || starts.some((start) => start === typed)) {
    return SOCIAL_NETWORKS[to].prefix;
  }
  const from = detectedNetwork({ url });
  const start = from ? SOCIAL_NETWORKS[from].prefix : null;
  if (from === to || !start || !url.startsWith(start)) return url;
  return SOCIAL_NETWORKS[to].prefix + url.slice(start.length);
}

/** The refusals of one row, keyed by field name (`socialLinks.2.url` → `url`). */
function rowErrors({ errors, index }: RowErrorsInput): FieldErrors {
  const prefix = `socialLinks.${index}.`;
  return Object.fromEntries(
    Object.entries(errors)
      .filter(([field]) => field.startsWith(prefix))
      .map(([field, message]) => [field.slice(prefix.length), message]),
  );
}

/** The Church's Social Links: always public, staged into the screen's save bar. */
export function SocialSection({
  links,
  groups,
  errors,
  onChange,
}: SocialSectionProps) {
  const sizes = useControlSizes();
  const counter = React.useRef(0);
  const [editing, setEditing] = React.useState<SocialLinkDraft>();

  const add = (url: string) =>
    setEditing({ key: NEW_LINK_KEY, url, description: '', group: '' });

  const confirm = (draft: SocialLinkDraft) => {
    if (draft.key === NEW_LINK_KEY) {
      counter.current += 1;
      onChange([...links, { ...draft, key: `new-${counter.current}` }]);
    } else {
      onChange(links.map((link) => (link.key === draft.key ? draft : link)));
    }
    setEditing(undefined);
  };

  const move = ({ index, by }: MoveInput) => {
    const next = [...links];
    const [row] = next.splice(index, 1);
    next.splice(index + by, 0, row as SocialLinkDraft);
    onChange(next);
  };

  return (
    <div className="space-y-3">
      {errors.socialLinks ? (
        <p className="text-destructive text-sm" role="alert">
          {errors.socialLinks}
        </p>
      ) : null}
      <p className="text-muted-foreground text-sm">
        {m.church_settings_social_public_note()}{' '}
        {links.length ? m.church_settings_group_note() : null}
      </p>
      {links.length === 0 ? (
        <div className="space-y-3 rounded-lg border border-dashed p-4">
          <p className="text-muted-foreground text-sm">
            {m.church_settings_social_empty()}
          </p>
          <AddMenu onAdd={add} />
        </div>
      ) : (
        <>
          <ul className="divide-y rounded-lg border">
            {links.map((link, index) => {
              const network = detectedNetwork({ url: link.url });
              const name = network
                ? SOCIAL_NETWORKS[network].label
                : m.church_settings_social_untitled({ position: index + 1 });
              const Icon = network ? networkIcon({ network }) : Link2;
              const refusals = Object.entries(rowErrors({ errors, index })).map(
                ([field, message]) => (
                  <p
                    key={field}
                    className="text-destructive text-sm"
                    role="alert"
                  >
                    {message}
                  </p>
                ),
              );
              return (
                <li
                  key={link.key}
                  className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3"
                  data-testid="church-social-row"
                >
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="flex items-center gap-2 font-medium text-sm">
                      <Icon aria-hidden className="size-4 shrink-0" />
                      <span className="truncate">
                        {[name, link.description, link.group]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </p>
                    <p
                      className="truncate text-muted-foreground text-sm"
                      title={link.url}
                    >
                      {link.url}
                    </p>
                    {refusals}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size={sizes.icon}
                      aria-label={m.church_settings_social_move_up({ name })}
                      disabled={index === 0}
                      onClick={() => move({ index, by: -1 })}
                    >
                      <ArrowUp aria-hidden />
                    </Button>
                    <Button
                      variant="ghost"
                      size={sizes.icon}
                      aria-label={m.church_settings_social_move_down({ name })}
                      disabled={index === links.length - 1}
                      onClick={() => move({ index, by: 1 })}
                    >
                      <ArrowDown aria-hidden />
                    </Button>
                    <Button
                      variant="ghost"
                      size={sizes.icon}
                      aria-label={m.church_settings_social_edit({ name })}
                      onClick={() => setEditing(link)}
                    >
                      <Pencil aria-hidden />
                    </Button>
                    <Button
                      variant="ghost"
                      size={sizes.icon}
                      aria-label={m.church_settings_social_delete({ name })}
                      onClick={() =>
                        onChange(links.filter((row) => row.key !== link.key))
                      }
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
          <AddMenu onAdd={add} />
        </>
      )}
      {editing ? (
        <SocialLinkDialog
          link={editing}
          adding={editing.key === NEW_LINK_KEY}
          groups={groups}
          errors={rowErrors({
            errors,
            index: links.findIndex((link) => link.key === editing.key),
          })}
          onCancel={() => setEditing(undefined)}
          onConfirm={confirm}
        />
      ) : null}
    </div>
  );
}

/** The window that adds or changes one link; nothing is staged until confirmed. */
function SocialLinkDialog({
  link,
  adding,
  groups,
  errors,
  onCancel,
  onConfirm,
}: SocialLinkDialogProps) {
  const [draft, setDraft] = React.useState(link);
  const set = (changes: Partial<SocialLinkDraft>) =>
    setDraft((current) => ({ ...current, ...changes }));
  const network = detectedNetwork({ url: draft.url });
  const networkLabelId = React.useId();

  return (
    <ResponsiveFormSurface
      open
      medium
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      title={
        adding
          ? m.church_settings_social_dialog_add()
          : m.church_settings_social_dialog_edit()
      }
      footer={
        <>
          <Button variant="ghost" onClick={onCancel}>
            {m.church_settings_address_cancel()}
          </Button>
          <Button
            disabled={draft.url.trim() === ''}
            onClick={() => onConfirm(draft)}
          >
            {adding
              ? m.church_settings_address_confirm_add()
              : m.church_settings_address_confirm_edit()}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 pt-2 sm:grid-cols-2 md:pt-0">
        <div className="flex flex-col gap-1.5">
          <Label id={networkLabelId} className="font-medium text-sm">
            {m.church_settings_social_network()}
          </Label>
          <Select
            value={network ?? ''}
            onValueChange={(next) => {
              if (!isSocialNetwork(next)) return;
              set({ url: switchNetwork({ url: draft.url, to: next }) });
            }}
          >
            <SelectTrigger aria-labelledby={networkLabelId} className="w-full">
              <SelectValue
                placeholder={m.church_settings_social_network_unknown()}
              >
                {network ? <NetworkLabel network={network} /> : undefined}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {SOCIAL_NETWORK_KEYS.map((key) => (
                <SelectItem key={key} value={key}>
                  <NetworkLabel network={key} />
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <IconInputField
          icon={Link2}
          label={m.church_settings_social_url()}
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={draft.url}
          error={errors.url}
          onChange={(event) => set({ url: event.target.value })}
        />
        <IconInputField
          icon={Type}
          label={m.church_settings_social_description()}
          placeholder={m.church_settings_social_description_placeholder()}
          hint={m.church_settings_social_description_hint()}
          hideHint
          value={draft.description}
          error={errors.description}
          onChange={(event) => set({ description: event.target.value })}
        />
        <div className="flex flex-col gap-1.5">
          <GroupField
            value={draft.group}
            suggestions={groups}
            error={errors.group}
            onChange={(group) => set({ group })}
          />
        </div>
      </div>
    </ResponsiveFormSurface>
  );
}

/** *+ Rede social*: pick a network (its address start is pre-filled) or paste a link. */
function AddMenu({ onAdd }: AddMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>
        <Plus aria-hidden /> {m.church_settings_social_add()}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {SOCIAL_NETWORK_KEYS.map((key) => (
          <DropdownMenuItem
            key={key}
            onClick={() => onAdd(SOCIAL_NETWORKS[key].prefix)}
          >
            <NetworkLabel network={key} />
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => onAdd('')}>
          {m.church_settings_social_paste()}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function isSocialNetwork(value: unknown): value is SocialNetwork {
  return SOCIAL_NETWORK_KEYS.some((key) => key === value);
}

/** A network's icon and name, as the menu, the options and the picked value show it. */
function NetworkLabel({ network }: NetworkLabelProps) {
  const Icon = networkIcon({ network });
  return (
    <>
      <Icon aria-hidden className="size-4" />
      {SOCIAL_NETWORKS[network].label}
    </>
  );
}
