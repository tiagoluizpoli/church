import { m } from '@church/i18n/messages';
import {
  ArrowDown,
  ArrowUp,
  AtSign,
  Pencil,
  Phone,
  Trash2,
  Type,
} from 'lucide-react';
import * as React from 'react';
import type {
  ContactDialogProps,
  ContactsSectionProps,
  MoveInput,
  RowErrorsInput,
  UpdateInput,
} from './contacts-section.types';
import { IconInputField } from '@/components/icon-input-field';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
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
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import type {
  ContactForm,
  ContactType,
} from '@/features/core/church-settings/church-settings-form.types';
import { GroupField } from '@/features/core/church-settings/components/group-field';
import { useControlSizes } from '@/shared/hooks/use-control-sizes';

const CONTACT_TYPES: ContactType[] = ['mobile', 'landline', 'email'];

const TYPE_LABELS: Record<ContactType, () => string> = {
  mobile: m.church_settings_contact_kind_mobile,
  landline: m.church_settings_contact_kind_landline,
  email: m.church_settings_contact_kind_email,
};

const NEW_CONTACT: ContactForm = {
  key: 'draft',
  type: 'mobile',
  value: '',
  description: '',
  isWhatsApp: false,
  isPublic: false,
  group: '',
};

function isContactType(value: unknown): value is ContactType {
  return CONTACT_TYPES.some((type) => type === value);
}

/** The *Contatos* section: any number of Church Contacts, private until confirmed public. */
export function ContactsSection({
  contacts,
  groups,
  errors,
  onChange,
}: ContactsSectionProps) {
  const sizes = useControlSizes();
  const [confirming, setConfirming] = React.useState<string | null>(null);
  const [editingKey, setEditingKey] = React.useState<string | null | undefined>(
    undefined,
  );
  const counter = React.useRef(0);
  const editing = contacts.find(({ key }) => key === editingKey);
  const confirmingContact = contacts.find(({ key }) => key === confirming);

  const update = ({ key, changes }: UpdateInput) =>
    onChange(
      contacts.map((contact) =>
        contact.key === key ? { ...contact, ...changes } : contact,
      ),
    );

  const confirm = (draft: ContactForm) => {
    if (editing) {
      onChange(
        contacts.map((contact) =>
          contact.key === editing.key ? draft : contact,
        ),
      );
    } else {
      counter.current += 1;
      onChange([...contacts, { ...draft, key: `new-${counter.current}` }]);
    }
    setEditingKey(undefined);
  };

  const move = ({ index, offset }: MoveInput) => {
    const next = [...contacts];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(index + offset, 0, moved);
    onChange(next);
  };

  return (
    <div className="space-y-3">
      {errors.contacts ? (
        <p className="text-destructive text-sm" role="alert">
          {errors.contacts}
        </p>
      ) : null}
      {contacts.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-muted-foreground text-sm">
          {m.church_settings_contacts_empty()}
        </p>
      ) : (
        <>
          <p className="text-muted-foreground text-sm">
            {m.church_settings_group_note()}
          </p>
          <ul className="divide-y rounded-lg border">
            {contacts.map((contact, index) => {
              const position = index + 1;
              const Icon = contact.type === 'email' ? AtSign : Phone;
              const details = [
                TYPE_LABELS[contact.type](),
                contact.isWhatsApp && contact.type !== 'email'
                  ? m.church_settings_contact_whatsapp()
                  : '',
                contact.description,
                contact.group,
              ]
                .filter(Boolean)
                .join(' · ');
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
                  key={contact.key}
                  className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3"
                  data-testid="church-contact-row"
                >
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="flex items-center gap-2 font-medium text-sm">
                      <Icon aria-hidden className="size-4 shrink-0" />
                      <span className="truncate" title={contact.value}>
                        {contact.value}
                      </span>
                    </p>
                    <p className="truncate text-muted-foreground text-sm">
                      {details}
                    </p>
                    {refusals}
                  </div>
                  <div className="flex items-center gap-1">
                    <Switch
                      aria-label={m.church_settings_contact_public()}
                      checked={contact.isPublic}
                      onCheckedChange={(checked) => {
                        if (checked) setConfirming(contact.key);
                        else
                          update({
                            key: contact.key,
                            changes: { isPublic: false },
                          });
                      }}
                    />
                    <span
                      aria-hidden
                      className="w-14 text-muted-foreground text-xs"
                    >
                      {m.church_settings_contact_public()}
                    </span>
                    <Button
                      variant="ghost"
                      size={sizes.icon}
                      disabled={index === 0}
                      aria-label={m.church_settings_contact_move_up({
                        position,
                      })}
                      onClick={() => move({ index, offset: -1 })}
                    >
                      <ArrowUp aria-hidden />
                    </Button>
                    <Button
                      variant="ghost"
                      size={sizes.icon}
                      disabled={index === contacts.length - 1}
                      aria-label={m.church_settings_contact_move_down({
                        position,
                      })}
                      onClick={() => move({ index, offset: 1 })}
                    >
                      <ArrowDown aria-hidden />
                    </Button>
                    <Button
                      variant="ghost"
                      size={sizes.icon}
                      aria-label={m.church_settings_contact_edit({ position })}
                      onClick={() => setEditingKey(contact.key)}
                    >
                      <Pencil aria-hidden />
                    </Button>
                    <Button
                      variant="ghost"
                      size={sizes.icon}
                      aria-label={m.church_settings_contact_remove({
                        position,
                      })}
                      onClick={() =>
                        onChange(
                          contacts.filter(({ key }) => key !== contact.key),
                        )
                      }
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <Button variant="outline" onClick={() => setEditingKey(null)}>
        {m.church_settings_contacts_add()}
      </Button>
      {editingKey === undefined ? null : (
        <ContactDialog
          contact={editing}
          groups={groups}
          errors={
            editing
              ? rowErrors({ errors, index: contacts.indexOf(editing) })
              : {}
          }
          onCancel={() => setEditingKey(undefined)}
          onConfirm={confirm}
        />
      )}
      <AlertDialog
        open={confirmingContact !== undefined}
        onOpenChange={(open) => {
          if (!open) setConfirming(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {m.church_settings_contact_public_confirm_title()}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {m.church_settings_contact_public_confirm_body({
                value: confirmingContact?.value ?? '',
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              {m.church_settings_contact_public_confirm_cancel()}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirming)
                  update({ key: confirming, changes: { isPublic: true } });
                setConfirming(null);
              }}
            >
              {m.church_settings_contact_public_confirm_action()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** The window that adds or changes one contact; nothing is staged until confirmed. */
function ContactDialog({
  contact,
  groups,
  errors,
  onCancel,
  onConfirm,
}: ContactDialogProps) {
  const [draft, setDraft] = React.useState<ContactForm>(contact ?? NEW_CONTACT);
  const set = (changes: Partial<ContactForm>) =>
    setDraft((current) => ({ ...current, ...changes }));
  const isEmail = draft.type === 'email';
  const adding = contact === undefined;
  const kindLabelId = React.useId();

  return (
    <ResponsiveFormSurface
      open
      medium
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      title={
        adding
          ? m.church_settings_contact_dialog_add()
          : m.church_settings_contact_dialog_edit()
      }
      footer={
        <>
          <Button variant="ghost" onClick={onCancel}>
            {m.church_settings_address_cancel()}
          </Button>
          <Button
            disabled={draft.value.trim() === ''}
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
          <Label id={kindLabelId} className="font-medium text-sm">
            {m.church_settings_contact_kind_label()}
          </Label>
          <Select
            value={draft.type}
            onValueChange={(type) => {
              if (isContactType(type)) set({ type });
            }}
          >
            <SelectTrigger aria-labelledby={kindLabelId} className="w-full">
              <SelectValue>{TYPE_LABELS[draft.type]()}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {CONTACT_TYPES.map((type) => (
                <SelectItem key={type} value={type}>
                  {TYPE_LABELS[type]()}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <IconInputField
          icon={isEmail ? AtSign : Phone}
          label={
            isEmail
              ? m.church_settings_contact_email_label()
              : m.church_settings_contact_phone_label()
          }
          value={draft.value}
          error={errors.value}
          inputMode={isEmail ? 'email' : 'tel'}
          autoComplete="off"
          onChange={(event) => set({ value: event.target.value })}
        />
        <IconInputField
          icon={Type}
          label={m.church_settings_contact_description_label()}
          placeholder={m.church_settings_contact_description_placeholder()}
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
        {isEmail ? null : (
          <Label className="flex min-h-11 items-center gap-2 font-normal text-sm md:min-h-6">
            <Checkbox
              checked={draft.isWhatsApp}
              onCheckedChange={(checked) =>
                set({ isWhatsApp: checked === true })
              }
            />
            {m.church_settings_contact_whatsapp()}
          </Label>
        )}
      </div>
    </ResponsiveFormSurface>
  );
}

/** The refusals of one row, keyed by field name (`contacts.2.value` → `value`). */
function rowErrors({ errors, index }: RowErrorsInput): Record<string, string> {
  const prefix = `contacts.${index}.`;
  return Object.fromEntries(
    Object.entries(errors)
      .filter(([field]) => field.startsWith(prefix))
      .map(([field, message]) => [field.slice(prefix.length), message]),
  );
}
