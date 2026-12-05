// PROTOTYPE (#1409 Adding a Church Member to a Ministry: screens): throwaway, lives only on prototype/1409-add-member-to-ministry.
// Three variants of where the add starts and how the picker looks, on the person detail page and a new Ministry "Membros" tab.
// Reads are real (people, Ministries, Roles); the add itself is local state only. Switch with ?variant=A|B|C and ?state=admin|leader|elsewhere.
import { Link } from '@tanstack/react-router';
import { Check, Plus, Search, UserPlus, X } from 'lucide-react';
import { type ReactNode, useId, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  type PrototypeOption,
  PrototypeSwitcher,
  usePrototypeParams,
} from '@/components/prototype-switcher';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { DataTable } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useMinistryList } from '@/features/ministries/ministry-queries';
import { useMinistryRoles } from '@/features/ministries/role-queries';
import { usePeopleList } from '@/features/people/people-queries';
import type {
  GetPerson200,
  ListPeople200ItemsItem,
} from '@/infrastructure/api/churchAPI.schemas';

const VARIANTS: PrototypeOption[] = [
  { key: 'A', name: 'Botão e janela' },
  { key: 'B', name: 'Lista ao lado, vários de uma vez' },
  { key: 'C', name: 'Direto na lista' },
];
const STATES: PrototypeOption[] = [
  { key: 'admin', name: 'Você é admin' },
  { key: 'leader', name: 'Você é líder' },
  { key: 'elsewhere', name: 'Pessoa voluntária em outra igreja' },
];
const ELSEWHERE_NOTE = 'participa como voluntário em outra igreja';

type Level = 'volunteer' | 'leader';
interface Draft {
  level: Level;
  roleIds: string[];
}
const EMPTY_DRAFT: Draft = { level: 'volunteer', roleIds: [] };
const draftValid = (draft: Draft) =>
  draft.level === 'leader' || draft.roleIds.length > 0;

function usePrototype() {
  const { variant, state } = usePrototypeParams({
    variants: VARIANTS,
    states: STATES,
  });
  return {
    variant,
    isAdmin: state !== 'leader',
    elsewhereDemo: state === 'elsewhere',
  };
}

function levelLabel(level: Level) {
  return level === 'leader' ? 'Líder' : 'Voluntário';
}

interface AnnounceInput {
  name: string;
  ministry: string;
  self?: boolean;
}

function announce({ name, ministry, self }: AnnounceInput) {
  toast.success(`${name} agora faz parte de ${ministry}.`, {
    description: self
      ? 'Você se adicionou, então não há aviso.'
      : `${name.split(' ')[0]} recebe um aviso.`,
  });
}

// ─── Shared fields ────────────────────────────────────────────────────────────

interface DraftFieldsProps {
  ministryId: string;
  draft: Draft;
  onChange: (draft: Draft) => void;
  isAdmin: boolean;
  compact?: boolean;
}

/** Level (admin only) and Roles; a leader always adds at volunteer level. */
function DraftFields({
  ministryId,
  draft,
  onChange,
  isAdmin,
  compact,
}: DraftFieldsProps) {
  const id = useId();
  const roles = useMinistryRoles({ ministryId }).data?.roles ?? [];
  const toggle = (roleId: string) =>
    onChange({
      ...draft,
      roleIds: draft.roleIds.includes(roleId)
        ? draft.roleIds.filter((x) => x !== roleId)
        : [...draft.roleIds, roleId],
    });
  return (
    <div
      className={
        compact ? 'flex flex-wrap items-center gap-x-4 gap-y-2' : 'space-y-4'
      }
    >
      {isAdmin ? (
        <fieldset className={compact ? 'flex items-center gap-2' : 'space-y-2'}>
          <legend className={compact ? 'sr-only' : 'font-medium text-sm'}>
            Entra como
          </legend>
          <RadioGroup
            value={draft.level}
            onValueChange={(value) =>
              onChange({ ...draft, level: value as Level })
            }
            className="flex gap-4"
          >
            {(['volunteer', 'leader'] as const).map((level) => (
              <div
                key={level}
                className="flex min-h-11 items-center gap-2 md:min-h-0"
              >
                <RadioGroupItem value={level} id={`${id}-${level}`} />
                <Label htmlFor={`${id}-${level}`}>{levelLabel(level)}</Label>
              </div>
            ))}
          </RadioGroup>
        </fieldset>
      ) : compact ? null : (
        <p className="text-muted-foreground text-sm">Entra como voluntário.</p>
      )}
      <fieldset
        className={
          compact ? 'flex flex-wrap items-center gap-1.5' : 'space-y-2'
        }
      >
        <legend className={compact ? 'sr-only' : 'font-medium text-sm'}>
          Funções{draft.level === 'leader' ? ' (opcional)' : ''}
        </legend>
        {roles.length === 0 ? (
          <span className="text-muted-foreground text-sm">
            Este ministério ainda não tem funções.
          </span>
        ) : compact ? (
          roles.map((role) => {
            const on = draft.roleIds.includes(role.id);
            return (
              <button
                key={role.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(role.id)}
                className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 text-xs ${on ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted'}`}
              >
                {on ? <Check className="size-3" /> : null}
                {role.name}
              </button>
            );
          })
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {roles.map((role) => (
              <li
                key={role.id}
                className="flex min-h-11 items-center gap-2 md:min-h-0"
              >
                <Checkbox
                  id={`${id}-role-${role.id}`}
                  checked={draft.roleIds.includes(role.id)}
                  onCheckedChange={() => toggle(role.id)}
                />
                <Label htmlFor={`${id}-role-${role.id}`}>{role.name}</Label>
              </li>
            ))}
          </ul>
        )}
      </fieldset>
      {!compact && !draftValid(draft) ? (
        <p className="text-muted-foreground text-xs">
          Como voluntário, escolha pelo menos uma função.
        </p>
      ) : null}
    </div>
  );
}

interface Candidate extends ListPeople200ItemsItem {
  elsewhere: boolean;
}

/** Church Members with no membership in this Ministry. shortcut: the "volunteers in another Church" flag is faked on the 2nd candidate; the real read adds it. */
interface CandidatesInput {
  ministryId: string;
  added: string[];
}

function useCandidates({ ministryId, added }: CandidatesInput) {
  const query = usePeopleList({ filters: {} });
  const people = query.data?.pages.flatMap((page) => page.items) ?? [];
  return people
    .filter(
      (person) =>
        !person.ministries.some((x) => x.id === ministryId) &&
        !added.includes(person.id),
    )
    .map((person, index) => ({ ...person, elsewhere: index === 1 }));
}

interface CandidateRowProps {
  candidate: Candidate;
  control: ReactNode;
  htmlFor: string;
}

function CandidateRow({ candidate, control, htmlFor }: CandidateRowProps) {
  return (
    <li
      className={`flex min-h-11 items-center gap-3 rounded-md px-2 py-1.5 ${candidate.elsewhere ? 'opacity-60' : 'hover:bg-muted/60'}`}
    >
      {control}
      <Label
        htmlFor={htmlFor}
        className="min-w-0 flex-1 flex-col items-start gap-0"
      >
        <span className="truncate font-medium">{candidate.name}</span>
        <span className="truncate font-normal text-muted-foreground text-xs">
          {candidate.elsewhere ? ELSEWHERE_NOTE : candidate.email}
        </span>
      </Label>
    </li>
  );
}

interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  label: string;
}

function SearchField({ value, onChange, label }: SearchFieldProps) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-11 pl-8 md:min-h-0"
      />
    </div>
  );
}

interface MatchInput {
  candidate: Candidate;
  search: string;
}

const matches = ({ candidate, search }: MatchInput) =>
  `${candidate.name} ${candidate.email}`
    .toLowerCase()
    .includes(search.trim().toLowerCase());

// ─── Ministry "Membros" tab ───────────────────────────────────────────────────

interface AddedRow {
  person: Candidate;
  level: Level;
}

interface AddFromMinistryProps {
  ministryId: string;
  ministryName: string;
  isAdmin: boolean;
  candidates: Candidate[];
  onAdded: (rows: AddedRow[]) => void;
}

/** A: a body button opens a dialog with one person, then level and Roles. */
function AddDialogFromMinistry({
  ministryId,
  ministryName,
  isAdmin,
  candidates,
  onAdded,
}: AddFromMinistryProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [personId, setPersonId] = useState('');
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const person = candidates.find((x) => x.id === personId);
  const close = () => {
    setOpen(false);
    setPersonId('');
    setSearch('');
    setDraft(EMPTY_DRAFT);
  };
  return (
    <>
      <Button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-11 md:min-h-0"
      >
        <UserPlus />
        Adicionar pessoa
      </Button>
      <ResponsiveFormSurface
        open={open}
        onOpenChange={(next) => (next ? setOpen(true) : close())}
        title={`Adicionar a ${ministryName}`}
        description="Quem já é da igreja entra na hora, sem convite."
        footer={
          <>
            <Button type="button" variant="outline" onClick={close}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={!person || !draftValid(draft)}
              onClick={() => {
                if (!person) return;
                onAdded([{ person, level: draft.level }]);
                announce({ name: person.name, ministry: ministryName });
                close();
              }}
            >
              Adicionar
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <div className="space-y-2">
            <p className="font-medium text-sm">Pessoa</p>
            <SearchField
              value={search}
              onChange={setSearch}
              label="Buscar por nome ou e-mail"
            />
            <RadioGroup
              value={personId}
              onValueChange={(value) => setPersonId(value as string)}
            >
              <ul className="max-h-56 overflow-y-auto rounded-md border p-1">
                {candidates
                  .filter((x) => matches({ candidate: x, search }))
                  .map((candidate) => (
                    <CandidateRow
                      key={candidate.id}
                      candidate={candidate}
                      htmlFor={`${id}-${candidate.id}`}
                      control={
                        <RadioGroupItem
                          value={candidate.id}
                          id={`${id}-${candidate.id}`}
                          disabled={candidate.elsewhere}
                        />
                      }
                    />
                  ))}
              </ul>
            </RadioGroup>
            <p className="text-muted-foreground text-xs">
              Não está na lista? Quem ainda não é da igreja entra por convite.
            </p>
          </div>
          {person ? (
            <DraftFields
              ministryId={ministryId}
              draft={draft}
              onChange={setDraft}
              isAdmin={isAdmin}
            />
          ) : null}
        </div>
      </ResponsiveFormSurface>
    </>
  );
}

/** B: a side list beside the members; tick several, one level and Roles for all. */
function AddPanelFromMinistry({
  ministryId,
  ministryName,
  isAdmin,
  candidates,
  onAdded,
}: AddFromMinistryProps) {
  const id = useId();
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const chosen = candidates.filter((x) => picked.includes(x.id));
  return (
    <Card className="surface-panel lg:sticky lg:top-4">
      <CardContent className="space-y-4">
        <div className="space-y-1">
          <h2 className="font-medium">Adicionar ao ministério</h2>
          <p className="text-muted-foreground text-sm">
            Pessoas da igreja que ainda não estão em {ministryName}.
          </p>
        </div>
        <SearchField
          value={search}
          onChange={setSearch}
          label="Buscar por nome ou e-mail"
        />
        <ul className="max-h-72 overflow-y-auto rounded-md border p-1">
          {candidates
            .filter((x) => matches({ candidate: x, search }))
            .map((candidate) => (
              <CandidateRow
                key={candidate.id}
                candidate={candidate}
                htmlFor={`${id}-${candidate.id}`}
                control={
                  <Checkbox
                    id={`${id}-${candidate.id}`}
                    disabled={candidate.elsewhere}
                    checked={picked.includes(candidate.id)}
                    onCheckedChange={(checked) =>
                      setPicked((current) =>
                        checked === true
                          ? [...current, candidate.id]
                          : current.filter((x) => x !== candidate.id),
                      )
                    }
                  />
                }
              />
            ))}
        </ul>
        {chosen.length > 0 ? (
          <div className="space-y-4 border-t pt-4">
            <p className="text-sm">
              {chosen.length === 1
                ? chosen[0].name
                : `${chosen.length} pessoas`}{' '}
              entra
              {chosen.length === 1 ? '' : 'm'} com:
            </p>
            <DraftFields
              ministryId={ministryId}
              draft={draft}
              onChange={setDraft}
              isAdmin={isAdmin}
            />
            <Button
              type="button"
              className="w-full"
              disabled={!draftValid(draft)}
              onClick={() => {
                onAdded(
                  chosen.map((person) => ({ person, level: draft.level })),
                );
                toast.success(
                  `${chosen.length === 1 ? chosen[0].name : `${chosen.length} pessoas`} agora em ${ministryName}.`,
                  { description: 'Cada uma recebe um aviso.' },
                );
                setPicked([]);
                setDraft(EMPTY_DRAFT);
              }}
            >
              Adicionar {chosen.length === 1 ? '' : `${chosen.length} pessoas`}
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** C: an "add" line at the top of the members table; picking opens a draft row with chip Roles. */
function AddInlineFromMinistry({
  ministryId,
  ministryName,
  isAdmin,
  candidates,
  onAdded,
}: AddFromMinistryProps) {
  const [search, setSearch] = useState('');
  const [focused, setFocused] = useState(false);
  const [person, setPerson] = useState<Candidate>();
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const suggestions = candidates
    .filter((x) => matches({ candidate: x, search }))
    .slice(0, 6);
  if (person) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-md border border-primary/40 border-dashed bg-primary/5 px-3 py-2">
        <span className="font-medium">{person.name}</span>
        <DraftFields
          ministryId={ministryId}
          draft={draft}
          onChange={setDraft}
          isAdmin={isAdmin}
          compact
        />
        <div className="ml-auto flex gap-2">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setPerson(undefined)}
          >
            <X />
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!draftValid(draft)}
            title={
              draftValid(draft) ? undefined : 'Escolha pelo menos uma função'
            }
            onClick={() => {
              onAdded([{ person, level: draft.level }]);
              announce({ name: person.name, ministry: ministryName });
              setPerson(undefined);
              setSearch('');
              setDraft(EMPTY_DRAFT);
            }}
          >
            <Check />
            Adicionar
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="relative">
      <div className="flex items-center gap-2 rounded-md border border-dashed px-3">
        <Plus className="size-4 text-muted-foreground" />
        <input
          aria-label="Adicionar pessoa da igreja"
          placeholder="Adicionar pessoa da igreja…"
          className="min-h-11 flex-1 bg-transparent text-sm outline-none md:min-h-9"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 150)}
        />
      </div>
      {focused ? (
        <ul className="absolute inset-x-0 top-full z-20 mt-1 rounded-md border bg-popover p-1 shadow-lg">
          {suggestions.length === 0 ? (
            <li className="px-2 py-2 text-muted-foreground text-sm">
              Ninguém da igreja com esse nome fora do ministério.
            </li>
          ) : (
            suggestions.map((candidate) => (
              <li key={candidate.id}>
                <button
                  type="button"
                  disabled={candidate.elsewhere}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => setPerson(candidate)}
                  className="flex w-full items-baseline gap-2 rounded px-2 py-1.5 text-left text-sm enabled:hover:bg-muted disabled:opacity-60"
                >
                  <span className="font-medium">{candidate.name}</span>
                  <span className="truncate text-muted-foreground text-xs">
                    {candidate.elsewhere ? ELSEWHERE_NOTE : candidate.email}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}

interface MinistryMembersPrototypeProps {
  ministryId: string;
  ministryName: string;
}

/** The Ministry's own "Membros" tab, which does not exist on develop; the add hangs off it. */
export function MinistryMembersPrototype({
  ministryId,
  ministryName,
}: MinistryMembersPrototypeProps) {
  const { variant, isAdmin } = usePrototype();
  const [added, setAdded] = useState<AddedRow[]>([]);
  const members =
    usePeopleList({ filters: { ministryId } }).data?.pages.flatMap(
      (page) => page.items,
    ) ?? [];
  const candidates = useCandidates({
    ministryId,
    added: added.map((x) => x.person.id),
  });
  const rows = useMemo(
    () => [
      ...added.map(({ person, level }) => ({
        id: person.id,
        name: person.name,
        email: person.email,
        level,
        isNew: true,
      })),
      ...members.map((person) => ({
        id: person.id,
        name: person.name,
        email: person.email,
        level: (person.ministries.find((x) => x.id === ministryId)
          ?.ministryAccessLevel ?? 'volunteer') as Level,
        isNew: false,
      })),
    ],
    [added, members, ministryId],
  );
  const addProps: AddFromMinistryProps = {
    ministryId,
    ministryName,
    isAdmin,
    candidates,
    onAdded: (next) => setAdded((current) => [...next, ...current]),
  };
  const table = (
    <DataTable
      aria-label={`Membros de ${ministryName}`}
      columns={[
        { id: 'name', name: 'Nome', isRowHeader: true },
        { id: 'email', name: 'E-mail' },
        { id: 'level', name: 'Nível' },
        { id: 'actions', name: 'Ações' },
      ]}
      items={rows}
      rowId={({ item }) => item.id}
      renderCell={({ item, column }) => {
        if (column.id === 'name')
          return (
            <span className="flex items-center gap-2 font-medium">
              {item.name}
              {item.isNew ? <Badge variant="secondary">agora</Badge> : null}
            </span>
          );
        if (column.id === 'email')
          return <span className="text-muted-foreground">{item.email}</span>;
        if (column.id === 'level')
          return <Badge variant="outline">{levelLabel(item.level)}</Badge>;
        return (
          <div className="flex justify-end">
            <Link
              to="/app/people/$memberId"
              params={{ memberId: item.id }}
              className={buttonVariants({ variant: 'outline', size: 'xs' })}
            >
              Ver
            </Link>
          </div>
        );
      }}
      renderMobileCard={({ item }) => (
        <div className="surface-subtle workspace-panel space-y-1">
          <p className="font-medium">{item.name}</p>
          <p className="text-muted-foreground text-sm">
            {levelLabel(item.level)}
          </p>
        </div>
      )}
    />
  );
  return (
    <>
      {variant === 'A' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-muted-foreground text-sm">
              {rows.length} pessoas neste ministério
            </p>
            <AddDialogFromMinistry {...addProps} />
          </div>
          <Card className="surface-panel">
            <CardContent>{table}</CardContent>
          </Card>
        </div>
      ) : variant === 'B' ? (
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
          <Card className="surface-panel">
            <CardContent>{table}</CardContent>
          </Card>
          <AddPanelFromMinistry {...addProps} />
        </div>
      ) : (
        <Card className="surface-panel">
          <CardContent className="space-y-3">
            <AddInlineFromMinistry {...addProps} />
            {table}
          </CardContent>
        </Card>
      )}
      <PrototypeSwitcher variants={VARIANTS} states={STATES} />
    </>
  );
}

// ─── Person detail ────────────────────────────────────────────────────────────

interface PersonAddProps {
  person: GetPerson200;
}

interface AvailableMinistriesInput {
  person: GetPerson200;
  isAdmin: boolean;
  added: string[];
}

function useAvailableMinistries({
  person,
  isAdmin,
  added,
}: AvailableMinistriesInput) {
  const all = useMinistryList({ enabled: true }).data?.ministries ?? [];
  const open = all.filter(
    (x) =>
      !person.ministries.some((y) => y.ministryId === x.id) &&
      !added.includes(x.id),
  );
  // shortcut: a leader's own Ministry is faked as the first one available; the real read narrows to led Ministries.
  return isAdmin ? open : open.slice(0, 1);
}

interface ElsewhereNoticeProps {
  name: string;
}

function ElsewhereNotice({ name }: ElsewhereNoticeProps) {
  return (
    <p className="rounded-md border border-dashed px-3 py-2 text-muted-foreground text-sm">
      {name} participa como voluntário em outra igreja, então não dá para
      adicioná-lo a um ministério daqui. Só ele pode pedir a transferência.
    </p>
  );
}

/** A: a button beside the "Ministérios" heading opens a dialog: Ministry, level, Roles. */
function PersonAddDialog({
  person,
  ministries,
  isAdmin,
  onAdded,
}: PersonVariantProps) {
  const [open, setOpen] = useState(false);
  const [ministryId, setMinistryId] = useState('');
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const ministry = ministries.find((x) => x.id === ministryId);
  const close = () => {
    setOpen(false);
    setMinistryId('');
    setDraft(EMPTY_DRAFT);
  };
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        disabled={ministries.length === 0}
      >
        <Plus />
        Adicionar a um ministério
      </Button>
      <ResponsiveFormSurface
        open={open}
        onOpenChange={(next) => (next ? setOpen(true) : close())}
        title={`Adicionar ${person.name} a um ministério`}
        description="Entra na hora, sem convite."
        footer={
          <>
            <Button type="button" variant="outline" onClick={close}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={!ministry || !draftValid(draft)}
              onClick={() => {
                if (!ministry) return;
                onAdded({
                  ministryId: ministry.id,
                  ministryName: ministry.name,
                  ...draft,
                });
                close();
              }}
            >
              Adicionar
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="proto-ministry">Ministério</Label>
            <Select
              value={ministryId}
              onValueChange={(value) => setMinistryId((value as string) ?? '')}
            >
              <SelectTrigger id="proto-ministry" className="w-full">
                <SelectValue>
                  {ministry?.name ?? 'Escolha um ministério'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {ministries.map((x) => (
                  <SelectItem key={x.id} value={x.id}>
                    {x.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {ministry ? (
            <DraftFields
              ministryId={ministry.id}
              draft={draft}
              onChange={setDraft}
              isAdmin={isAdmin}
            />
          ) : null}
        </div>
      </ResponsiveFormSurface>
    </>
  );
}

/** B: every Ministry they are not in is a row with "Adicionar"; it opens in place. */
function PersonAddChecklist({
  ministries,
  isAdmin,
  onAdded,
}: PersonVariantProps) {
  const [openId, setOpenId] = useState('');
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  if (ministries.length === 0) return null;
  return (
    <section className="space-y-2">
      <h3 className="font-medium text-muted-foreground text-sm">
        Outros ministérios
      </h3>
      <ul className="divide-y rounded-md border">
        {ministries.map((ministry) => (
          <li key={ministry.id} className="space-y-3 px-4 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <span>{ministry.name}</span>
              {openId === ministry.id ? null : (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    setOpenId(ministry.id);
                    setDraft(EMPTY_DRAFT);
                  }}
                >
                  <Plus />
                  Adicionar
                </Button>
              )}
            </div>
            {openId === ministry.id ? (
              <div className="space-y-3 pb-1">
                <DraftFields
                  ministryId={ministry.id}
                  draft={draft}
                  onChange={setDraft}
                  isAdmin={isAdmin}
                />
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={!draftValid(draft)}
                    onClick={() => {
                      onAdded({
                        ministryId: ministry.id,
                        ministryName: ministry.name,
                        ...draft,
                      });
                      setOpenId('');
                    }}
                  >
                    Adicionar a {ministry.name}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setOpenId('')}
                  >
                    Cancelar
                  </Button>
                </div>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** C: a dashed card after the Ministry cards turns into a card form in place. */
function PersonAddCard({ ministries, isAdmin, onAdded }: PersonVariantProps) {
  const [editing, setEditing] = useState(false);
  const [ministryId, setMinistryId] = useState('');
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const ministry = ministries.find((x) => x.id === ministryId);
  if (ministries.length === 0) return null;
  if (!editing)
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed p-4 text-muted-foreground text-sm hover:bg-muted/50 hover:text-foreground"
      >
        <Plus className="size-4" />
        Adicionar a um ministério
      </button>
    );
  return (
    <div className="surface-panel space-y-3 border-primary/40 p-4">
      <div className="flex flex-wrap gap-1.5">
        {ministries.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={x.id === ministryId}
            onClick={() => {
              setMinistryId(x.id);
              setDraft(EMPTY_DRAFT);
            }}
            className={`rounded-md border px-3 py-1.5 text-sm ${x.id === ministryId ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted'}`}
          >
            {x.name}
          </button>
        ))}
      </div>
      {ministry ? (
        <DraftFields
          ministryId={ministry.id}
          draft={draft}
          onChange={setDraft}
          isAdmin={isAdmin}
          compact
        />
      ) : null}
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          disabled={!ministry || !draftValid(draft)}
          onClick={() => {
            if (!ministry) return;
            onAdded({
              ministryId: ministry.id,
              ministryName: ministry.name,
              ...draft,
            });
            setEditing(false);
            setMinistryId('');
          }}
        >
          Adicionar
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => setEditing(false)}
        >
          Cancelar
        </Button>
      </div>
    </div>
  );
}

interface AddedMinistry extends Draft {
  ministryId: string;
  ministryName: string;
}

interface PersonVariantProps {
  person: GetPerson200;
  ministries: { id: string; name: string }[];
  isAdmin: boolean;
  onAdded: (added: AddedMinistry) => void;
}

/** Mounted in the person detail's Ministérios section; `placement` says where each variant's piece goes. */
export function usePersonAddPrototype({ person }: PersonAddProps) {
  const { variant, isAdmin, elsewhereDemo } = usePrototype();
  const [added, setAdded] = useState<AddedMinistry[]>([]);
  const ministries = useAvailableMinistries({
    person,
    isAdmin,
    added: added.map((x) => x.ministryId),
  });
  const props: PersonVariantProps = {
    person,
    ministries,
    isAdmin,
    onAdded: (next) => {
      setAdded((current) => [...current, next]);
      announce({
        name: person.name,
        ministry: next.ministryName,
        self: person.churchAccess?.isSelf,
      });
    },
  };
  const addedCards = added.map((x) => (
    <li
      key={x.ministryId}
      className="surface-panel space-y-2 p-4 ring-1 ring-primary/30"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-medium">{x.ministryName}</h3>
        <Badge variant="outline">{levelLabel(x.level)}</Badge>
        <Badge variant="secondary">agora</Badge>
      </div>
      <p className="text-muted-foreground text-sm">
        {x.roleIds.length} função(ões) escolhida(s)
      </p>
    </li>
  ));
  const blocked = elsewhereDemo ? <ElsewhereNotice name={person.name} /> : null;
  return {
    headerAction:
      variant === 'A' && !elsewhereDemo ? <PersonAddDialog {...props} /> : null,
    addedCards,
    afterList:
      blocked ??
      (variant === 'B' ? (
        <PersonAddChecklist {...props} />
      ) : variant === 'C' ? (
        <PersonAddCard {...props} />
      ) : null),
    switcher: <PrototypeSwitcher variants={VARIANTS} states={STATES} />,
  };
}
