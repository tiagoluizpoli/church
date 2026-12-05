// PROTOTYPE (#1409 Adding a Church Member to a Ministry: screens): throwaway, lives only on prototype/1409-add-member-to-ministry.
// Variant A (picked), polished after the impeccable critique: the Ministry's Membros tab with its "Adicionar pessoa" dialog,
// and "Adicionar a um ministério" on the person page. Reads are real; the add is local state only. ?state=admin|leader|elsewhere.
import { useQueries } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Ban, Check, Info, Plus, Search, UserPlus } from 'lucide-react';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { HeaderStatChip } from '@/components/header-stat-chip';
import {
  PrototypeSwitcher,
  usePrototypeParams,
} from '@/components/prototype-switcher';
import type { PrototypeOption } from '@/components/prototype-switcher.types';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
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
import { useMinistryList } from '@/features/ministries/ministry-queries';
import { useMinistryRoles } from '@/features/ministries/role-queries';
import type {
  AddedMinistry,
  AddPersonDialogProps,
  AnnounceInput,
  Candidate,
  CandidateListProps,
  CandidatesInput,
  Draft,
  ElsewhereNoticeProps,
  InitialsProps,
  Level,
  LevelOptionsProps,
  MemberCellProps,
  MemberFilterBarProps,
  MemberFilters,
  MemberRow,
  MinistryMembersPrototypeProps,
  PersonAddDialogProps,
  PersonAddProps,
  PersonAddPrototype,
  RoleOption,
  RolePickerProps,
} from '@/features/people/components/add-to-ministry.prototype.types';
import {
  peopleDetailQueryKey,
  usePeopleList,
} from '@/features/people/people-queries';
import { useMediaQuery } from '@/hooks/use-media-query';
import { authClient } from '@/lib/auth-client';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { peopleApi } from '@/utils/api-instances';

const VARIANTS: PrototypeOption[] = [{ key: 'A', name: 'Botão e janela' }];
const STATES: PrototypeOption[] = [
  { key: 'admin', name: 'Você é admin' },
  { key: 'leader', name: 'Você é líder' },
  { key: 'elsewhere', name: 'Pessoa voluntária em outra igreja' },
];
// shortcut: a fixed 10 s; the spec reads it from a Platform-Operator-tunable value (no screen), shared with the Swap request cover.
const UNDO_WINDOW_MS = 10_000;
const EMPTY_DRAFT: Draft = { level: 'volunteer', roleIds: [] };
const ANY = 'any';
const LEVEL_LABEL: Record<Level, string> = {
  volunteer: 'Voluntário',
  leader: 'Líder do ministério',
};
const LEVEL_HINT: Record<Level, string> = {
  volunteer: 'Entra nas escalas pelas funções que você marcar.',
  leader: 'Monta as escalas e cuida das pessoas deste ministério.',
};

const draftValid = (draft: Draft) =>
  draft.level === 'leader' || draft.roleIds.length > 0;

function usePrototype() {
  const { state } = usePrototypeParams({ variants: VARIANTS, states: STATES });
  return { isAdmin: state !== 'leader', elsewhereDemo: state === 'elsewhere' };
}

function useSelfEmail() {
  return authClient.useSession().data?.user.email;
}

/** shortcut: "volunteers in another Church" is faked on one fixed person (lowest id with no Ministry, not you); the real read adds the flag. */
function useElsewhereId() {
  const self = useSelfEmail();
  const people =
    usePeopleList({ filters: {} }).data?.pages.flatMap((page) => page.items) ??
    [];
  return people
    .filter((person) => person.email !== self && person.ministries.length === 0)
    .map((person) => person.id)
    .sort()[0];
}

function announce({ name, ministry, self, onUndo }: AnnounceInput) {
  toast.success(
    self
      ? `Você agora faz parte de ${ministry}.`
      : `${name} agora faz parte de ${ministry}.`,
    {
      description: self
        ? 'Como foi você mesmo, ninguém recebe aviso.'
        : `${name.split(' ')[0]} recebe um aviso em ${UNDO_WINDOW_MS / 1000} segundos.`,
      duration: UNDO_WINDOW_MS,
      action: { label: 'Desfazer', onClick: onUndo },
    },
  );
}

function Initials({ name }: InitialsProps) {
  const letters = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('');
  return (
    <span
      aria-hidden
      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted font-medium text-muted-foreground text-xs"
    >
      {letters}
    </span>
  );
}

// ─── Shared fields ────────────────────────────────────────────────────────────

/** Level as two described options, so "Líder do ministério" can't be read as the Role "Líder". */
function LevelOptions({ value, onChange, isAdmin }: LevelOptionsProps) {
  const id = useId();
  if (!isAdmin) {
    return (
      <div className="space-y-1">
        <p className="font-medium text-sm">Entra como</p>
        <p className="text-sm">
          Voluntário.{' '}
          <span className="text-muted-foreground">
            Líderes adicionam pessoas como voluntárias.
          </span>
        </p>
      </div>
    );
  }
  return (
    <fieldset className="@container space-y-2">
      <legend className="font-medium text-sm">Entra como</legend>
      <RadioGroup
        value={value}
        onValueChange={(next) => onChange(next as Level)}
        className="grid @md:grid-cols-2 gap-2"
      >
        {(['volunteer', 'leader'] as const).map((level) => (
          <Label
            key={level}
            htmlFor={`${id}-${level}`}
            className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal has-[[data-checked]]:border-primary has-[[data-checked]]:bg-primary/5"
          >
            <RadioGroupItem
              value={level}
              id={`${id}-${level}`}
              className="mt-0.5"
            />
            <span className="space-y-0.5">
              <span className="block font-medium">{LEVEL_LABEL[level]}</span>
              <span className="block text-muted-foreground text-xs leading-snug">
                {LEVEL_HINT[level]}
              </span>
            </span>
          </Label>
        ))}
      </RadioGroup>
    </fieldset>
  );
}

/** Roles as toggle chips; the hint is the disabled button's reason. */
function RolePicker({
  roles,
  value,
  onChange,
  optional,
  hintId,
  waitingFor,
}: RolePickerProps) {
  const toggle = (roleId: string) =>
    onChange(
      value.includes(roleId)
        ? value.filter((x) => x !== roleId)
        : [...value, roleId],
    );
  return (
    <fieldset className="space-y-2" aria-describedby={hintId}>
      <legend className="font-medium text-sm">
        Funções na escala
        {optional ? (
          <span className="font-normal text-muted-foreground"> (opcional)</span>
        ) : null}
      </legend>
      {waitingFor ? (
        <p className="rounded-lg border border-dashed px-3 py-2.5 text-muted-foreground text-sm">
          {waitingFor}
        </p>
      ) : roles.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Este ministério ainda não tem funções. Crie as funções em Estrutura.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {roles.map((role) => {
            const on = value.includes(role.id);
            return (
              <button
                key={role.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(role.id)}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm transition-colors md:min-h-9 ${on ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted'}`}
              >
                {on ? <Check className="size-3.5" /> : null}
                {role.name}
              </button>
            );
          })}
        </div>
      )}
      <p
        id={hintId}
        className={`text-muted-foreground text-xs ${waitingFor ? 'hidden' : ''}`}
      >
        {optional
          ? 'Líderes do ministério podem ficar sem função.'
          : 'Marque pelo menos uma função.'}
      </p>
    </fieldset>
  );
}

// ─── Ministry "Membros" tab ───────────────────────────────────────────────────

/** Church Members not in this Ministry, searched on the server. shortcut: "not in this Ministry" and the flag are applied here; the spec gives the server a candidate query. */
function useCandidates({ ministryId, search, exclude }: CandidatesInput) {
  const self = useSelfEmail();
  const elsewhereId = useElsewhereId();
  const query = usePeopleList({
    filters: search.trim() ? { search: search.trim() } : {},
  });
  const candidates: Candidate[] = (
    query.data?.pages.flatMap((page) => page.items) ?? []
  )
    .filter(
      (person) =>
        !person.ministries.some((x) => x.id === ministryId) &&
        !exclude.includes(person.id),
    )
    .map((person) => ({
      ...person,
      elsewhere: person.id === elsewhereId,
      isSelf: person.email === self,
    }));
  return { candidates, isLoading: query.isLoading || query.isPlaceholderData };
}

function CandidateList({
  candidates,
  search,
  onSearch,
  picked,
  onPick,
  ministryName,
  isLoading,
}: CandidateListProps) {
  const id = useId();
  return (
    <div className="flex min-h-0 flex-col gap-3">
      <Label htmlFor={`${id}-search`} className="font-medium text-sm">
        Quem entra
      </Label>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id={`${id}-search`}
          type="search"
          autoFocus
          placeholder="Nome ou e-mail"
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          className="min-h-11 pl-9 md:min-h-9"
        />
      </div>
      {isLoading ? (
        <Pending label="Buscando pessoas" className="space-y-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </Pending>
      ) : candidates.length === 0 ? (
        <div className="space-y-2 py-6 text-center text-sm" role="status">
          <p>
            {search.trim()
              ? `Ninguém da igreja com “${search.trim()}” fora de ${ministryName}.`
              : `Todo mundo da igreja já está em ${ministryName}.`}
          </p>
          <p className="text-muted-foreground">
            Quem ainda não é da igreja entra por convite.{' '}
            <Link
              to="/app/people"
              className="text-foreground underline underline-offset-2"
            >
              Convidar em Pessoas
            </Link>
          </p>
        </div>
      ) : (
        <RadioGroup
          aria-label="Pessoa"
          value={picked?.id ?? ''}
          onValueChange={(value) => {
            const next = candidates.find((x) => x.id === value);
            if (next) onPick(next);
          }}
          className="-mx-2 min-h-0 flex-1 content-start gap-0.5 overflow-y-auto md:h-80 md:flex-none"
        >
          {candidates.map((candidate) => (
            <Label
              key={candidate.id}
              htmlFor={`${id}-${candidate.id}`}
              className={`flex min-h-14 items-center gap-3 rounded-lg px-2 py-2 font-normal ${candidate.elsewhere ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-muted/60 has-[[data-checked]]:bg-primary/8'}`}
            >
              <RadioGroupItem
                value={candidate.id}
                id={`${id}-${candidate.id}`}
                disabled={candidate.elsewhere}
                className="sr-only"
              />
              <Initials name={candidate.name} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span
                    className={`truncate font-medium ${candidate.elsewhere ? 'text-muted-foreground' : ''}`}
                  >
                    {candidate.name}
                  </span>
                  {candidate.isSelf ? (
                    <Badge variant="secondary">você</Badge>
                  ) : null}
                </span>
                <span className="block truncate text-muted-foreground text-xs">
                  {candidate.email}
                </span>
                {candidate.elsewhere ? (
                  <span className="mt-0.5 flex items-center gap-1 text-muted-foreground text-xs">
                    <Ban className="size-3.5 shrink-0" />
                    Participa como voluntário em outra igreja
                  </span>
                ) : null}
              </span>
              {picked?.id === candidate.id ? (
                <Check className="size-4 text-primary" />
              ) : null}
            </Label>
          ))}
        </RadioGroup>
      )}
    </div>
  );
}

/** A: the body button opens a wide dialog: who on the left, how they come in on the right; nothing moves when you pick. */
function AddPersonDialog({
  ministryId,
  ministryName,
  isAdmin,
  exclude,
  onAdded,
  onUndo,
}: AddPersonDialogProps) {
  const hintId = useId();
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<Candidate>();
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const roles = useMinistryRoles({ ministryId }).data?.roles ?? [];
  const { candidates, isLoading } = useCandidates({
    ministryId,
    search,
    exclude,
  });
  const close = () => {
    setOpen(false);
    setPicked(undefined);
    setSearch('');
    setDraft(EMPTY_DRAFT);
  };
  const ready = Boolean(picked) && draftValid(draft);
  const submit = () => {
    if (!picked) return;
    onAdded({
      id: picked.id,
      name: picked.name,
      email: picked.email,
      level: draft.level,
      roles: roles.filter((role) => draft.roleIds.includes(role.id)),
      isSelf: picked.isSelf,
    });
    announce({
      name: picked.name,
      ministry: ministryName,
      self: picked.isSelf,
      onUndo: () => onUndo(picked.id),
    });
    close();
  };
  const howPanel = picked ? (
    <div className="space-y-5">
      <LevelOptions
        value={draft.level}
        onChange={(level) => setDraft({ ...draft, level })}
        isAdmin={isAdmin}
      />
      <RolePicker
        roles={roles}
        value={draft.roleIds}
        onChange={(roleIds) => setDraft({ ...draft, roleIds })}
        optional={draft.level === 'leader'}
        hintId={hintId}
      />
    </div>
  ) : (
    <div className="flex h-full min-h-40 items-center justify-center rounded-lg border border-dashed p-6 text-center text-muted-foreground text-sm">
      Escolha uma pessoa para ver como ela entra.
    </div>
  );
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
        title={`Adicionar pessoa a ${ministryName}`}
        description="Para quem já é da igreja. Entra na hora, sem convite."
        wide
        footer={
          <>
            <Button type="button" variant="outline" onClick={close}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={!ready}
              aria-describedby={picked && !ready ? hintId : undefined}
              onClick={submit}
            >
              {picked ? `Adicionar ${picked.name.split(' ')[0]}` : 'Adicionar'}
            </Button>
          </>
        }
      >
        {isDesktop ? (
          <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <CandidateList
              candidates={candidates}
              search={search}
              onSearch={setSearch}
              picked={picked}
              onPick={(next) => {
                setPicked(next);
                setDraft(EMPTY_DRAFT);
              }}
              ministryName={ministryName}
              isLoading={isLoading}
            />
            <div className="md:border-l md:pl-8">{howPanel}</div>
          </div>
        ) : picked ? (
          <div className="space-y-5">
            <div className="flex items-center gap-3 rounded-lg border p-3">
              <Initials name={picked.name} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">
                  {picked.name}
                </span>
                <span className="block truncate text-muted-foreground text-xs">
                  {picked.email}
                </span>
              </span>
              <Button
                type="button"
                variant="ghost"
                className="min-h-11"
                onClick={() => setPicked(undefined)}
              >
                Trocar
              </Button>
            </div>
            {howPanel}
          </div>
        ) : (
          <CandidateList
            candidates={candidates}
            search={search}
            onSearch={setSearch}
            onPick={setPicked}
            ministryName={ministryName}
            isLoading={isLoading}
          />
        )}
      </ResponsiveFormSurface>
    </>
  );
}

function MemberFilterBar({ filters, onChange, roles }: MemberFilterBarProps) {
  const id = useId();
  return (
    <form
      aria-label="Filtrar membros"
      className="flex flex-col gap-3 md:flex-row md:items-end"
      onSubmit={(event) => event.preventDefault()}
    >
      <div className="flex min-w-48 flex-1 flex-col gap-1">
        <Label htmlFor={`${id}-search`}>Buscar</Label>
        <Input
          id={`${id}-search`}
          type="search"
          placeholder="Nome ou e-mail"
          value={filters.search}
          onChange={(event) =>
            onChange({ ...filters, search: event.target.value })
          }
          className="min-h-11 md:min-h-0"
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-level`}>Entra como</Label>
        <Select
          value={filters.level}
          onValueChange={(value) =>
            onChange({ ...filters, level: (value ?? ANY) as Level | 'any' })
          }
        >
          <SelectTrigger
            id={`${id}-level`}
            className="min-h-11 w-full md:min-h-0 md:w-48"
          >
            <SelectValue>
              {filters.level === ANY ? 'Todos' : LEVEL_LABEL[filters.level]}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>Todos</SelectItem>
            <SelectItem value="leader">{LEVEL_LABEL.leader}</SelectItem>
            <SelectItem value="volunteer">{LEVEL_LABEL.volunteer}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-role`}>Função</Label>
        <Select
          value={filters.roleId || ANY}
          onValueChange={(value) =>
            onChange({
              ...filters,
              roleId: !value || value === ANY ? '' : value,
            })
          }
        >
          <SelectTrigger
            id={`${id}-role`}
            className="min-h-11 w-full md:min-h-0 md:w-48"
          >
            <SelectValue>
              {roles.find((role) => role.id === filters.roleId)?.name ??
                'Todas'}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>Todas</SelectItem>
            {roles.map((role) => (
              <SelectItem key={role.id} value={role.id}>
                {role.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </form>
  );
}

function MemberName({ row }: MemberCellProps) {
  return (
    <span className="flex items-center gap-2">
      <span className="truncate font-medium">{row.name}</span>
      {row.isSelf ? <Badge variant="secondary">você</Badge> : null}
    </span>
  );
}

function MemberRoles({ row }: MemberCellProps) {
  if (row.roles.length === 0)
    return <span className="text-muted-foreground text-sm">Sem função</span>;
  return (
    <span className="flex flex-wrap gap-1.5">
      {row.roles.map((role) => (
        <Badge key={role.id} variant="outline">
          {role.name}
        </Badge>
      ))}
    </span>
  );
}

const EMPTY_FILTERS: MemberFilters = { search: '', level: ANY, roleId: '' };

/** The Ministry's own "Membros" tab, which does not exist on develop; the add hangs off it. */
export function MinistryMembersPrototype({
  ministryId,
  ministryName,
}: MinistryMembersPrototypeProps) {
  const { isAdmin } = usePrototype();
  const churchId = useCallerCapabilitiesScope()?.churchId;
  const self = useSelfEmail();
  const [filters, setFilters] = useState<MemberFilters>(EMPTY_FILTERS);
  const [added, setAdded] = useState<MemberRow[]>([]);
  const roles = useMinistryRoles({ ministryId }).data?.roles ?? [];
  const membersQuery = usePeopleList({
    filters: {
      ministryId,
      ...(filters.search.trim() ? { search: filters.search.trim() } : {}),
    },
  });
  const members = membersQuery.data?.pages.flatMap((page) => page.items) ?? [];
  // shortcut: one detail read per member for their Roles; the spec gives the members list its Roles (and the level/Role filters) server-side.
  const details = useQueries({
    queries: members.map((member) => ({
      queryKey: peopleDetailQueryKey({ churchId, memberId: member.id }),
      queryFn: () => peopleApi.getPerson(member.id),
    })),
  });
  const fromServer: MemberRow[] = members.map((member) => {
    const card = details
      .find((detail) => detail.data?.id === member.id)
      ?.data?.ministries.find((x) => x.ministryId === ministryId);
    return {
      id: member.id,
      name: member.name,
      email: member.email,
      level: (member.ministries.find((x) => x.id === ministryId)
        ?.ministryAccessLevel ?? 'volunteer') as Level,
      roles: card?.roles.map(({ id, name }) => ({ id, name })) ?? [],
      isSelf: member.email === self,
    };
  });
  const search = filters.search.trim().toLowerCase();
  // shortcut: local rows merged and re-sorted by name here; once real, the backend's ORDER BY places them.
  const rows = [
    ...added.filter((row) =>
      `${row.name} ${row.email}`.toLowerCase().includes(search),
    ),
    ...fromServer,
  ]
    .filter((row) => filters.level === ANY || row.level === filters.level)
    .filter(
      (row) =>
        !filters.roleId || row.roles.some((role) => role.id === filters.roleId),
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const all = [...added, ...fromServer];
  const isFiltered =
    filters.search !== '' || filters.level !== ANY || filters.roleId !== '';
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <HeaderStatChip
            testId="members-total"
            label="Pessoas"
            value={all.length}
          />
          <HeaderStatChip
            testId="members-leaders"
            label="Líderes"
            value={all.filter((row) => row.level === 'leader').length}
          />
          <HeaderStatChip
            testId="members-volunteers"
            label="Voluntários"
            value={all.filter((row) => row.level === 'volunteer').length}
          />
        </div>
        <AddPersonDialog
          ministryId={ministryId}
          ministryName={ministryName}
          isAdmin={isAdmin}
          exclude={added.map((row) => row.id)}
          onAdded={(row) => setAdded((current) => [...current, row])}
          onUndo={(memberId) =>
            setAdded((current) => current.filter((row) => row.id !== memberId))
          }
        />
      </div>
      <MemberFilterBar filters={filters} onChange={setFilters} roles={roles} />
      {rows.length === 0 && !membersQuery.isLoading ? (
        <div className="space-y-2" role="status">
          <p className="text-muted-foreground">
            {isFiltered
              ? 'Ninguém deste ministério com esses filtros.'
              : 'Ninguém neste ministério ainda.'}
          </p>
          {isFiltered ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 md:min-h-0"
              onClick={() => setFilters(EMPTY_FILTERS)}
            >
              Limpar filtros
            </Button>
          ) : null}
        </div>
      ) : (
        <Card className="surface-panel">
          <CardContent>
            <DataTable
              aria-label={`Membros de ${ministryName}`}
              columns={[
                { id: 'name', name: 'Nome', isRowHeader: true },
                { id: 'roles', name: 'Funções' },
                { id: 'level', name: 'Entra como' },
                { id: 'actions', name: 'Ações' },
              ]}
              items={rows}
              rowId={({ item }) => item.id}
              renderCell={({ item, column }) => {
                if (column.id === 'name') return <MemberName row={item} />;
                if (column.id === 'roles') return <MemberRoles row={item} />;
                if (column.id === 'level')
                  return (
                    <span className="text-sm">{LEVEL_LABEL[item.level]}</span>
                  );
                return (
                  <div className="flex justify-end">
                    <Link
                      to="/app/people/$memberId"
                      params={{ memberId: item.id }}
                      aria-label={`Ver ${item.name}`}
                      className={buttonVariants({
                        variant: 'outline',
                        size: 'xs',
                      })}
                    >
                      Ver
                    </Link>
                  </div>
                );
              }}
              renderMobileCard={({ item }) => (
                <Link
                  to="/app/people/$memberId"
                  params={{ memberId: item.id }}
                  className="surface-subtle workspace-panel block space-y-2"
                >
                  <MemberName row={item} />
                  <p className="text-muted-foreground text-sm">
                    {LEVEL_LABEL[item.level]}
                  </p>
                  <MemberRoles row={item} />
                </Link>
              )}
            />
          </CardContent>
        </Card>
      )}
      <PrototypeSwitcher variants={VARIANTS} states={STATES} />
    </div>
  );
}

// ─── Person detail ────────────────────────────────────────────────────────────

function ElsewhereNotice({ name }: ElsewhereNoticeProps) {
  return (
    <p className="flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm">
      <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <span>
        {name.split(' ')[0]} participa como voluntário em outra igreja, então
        não dá para incluir em um ministério daqui.{' '}
        <span className="text-muted-foreground">
          Só a própria pessoa pode pedir a transferência.
        </span>
      </span>
    </p>
  );
}

/** A: "Adicionar a um ministério" in the Ministérios heading opens a dialog: Ministry, level, Roles. */
function PersonAddDialog({
  person,
  ministries,
  isAdmin,
  onAdded,
}: PersonAddDialogProps) {
  const hintId = useId();
  const [open, setOpen] = useState(false);
  const [ministryId, setMinistryId] = useState('');
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const ministry = ministries.find((x) => x.id === ministryId);
  const roles = useMinistryRoles({ ministryId }).data?.roles ?? [];
  const ready = Boolean(ministry) && draftValid(draft);
  const close = () => {
    setOpen(false);
    setMinistryId('');
    setDraft(EMPTY_DRAFT);
  };
  return (
    <>
      <Button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-11 md:min-h-0"
      >
        <Plus />
        Adicionar a um ministério
      </Button>
      <ResponsiveFormSurface
        open={open}
        onOpenChange={(next) => (next ? setOpen(true) : close())}
        title={`Adicionar ${person.name.split(' ')[0]} a um ministério`}
        description="Entra na hora, sem convite."
        footer={
          <>
            <Button type="button" variant="outline" onClick={close}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={!ready}
              aria-describedby={ministry && !ready ? hintId : undefined}
              onClick={() => {
                if (!ministry) return;
                onAdded({
                  ministryId: ministry.id,
                  ministryName: ministry.name,
                  level: draft.level,
                  roles: roles.filter((role) =>
                    draft.roleIds.includes(role.id),
                  ),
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
            <Label htmlFor={`${hintId}-ministry`}>Ministério</Label>
            {ministries.length === 1 && !isAdmin ? (
              <p className="text-sm">{ministries[0].name}</p>
            ) : (
              <Select
                value={ministryId}
                onValueChange={(value) => {
                  setMinistryId((value as string) ?? '');
                  setDraft({ ...draft, roleIds: [] });
                }}
              >
                <SelectTrigger
                  id={`${hintId}-ministry`}
                  className="min-h-11 w-full md:min-h-0"
                >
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
            )}
          </div>
          <LevelOptions
            value={draft.level}
            onChange={(level) => setDraft({ ...draft, level })}
            isAdmin={isAdmin}
          />
          <RolePicker
            roles={roles}
            value={draft.roleIds}
            onChange={(roleIds) => setDraft({ ...draft, roleIds })}
            optional={draft.level === 'leader'}
            hintId={hintId}
            waitingFor={
              ministry ? undefined : 'Escolha o ministério para ver as funções.'
            }
          />
        </div>
      </ResponsiveFormSurface>
    </>
  );
}

/** Mounted in the person detail's Ministérios section: a heading action, the added cards, and the blocked notice. */
export function usePersonAddPrototype({
  person,
}: PersonAddProps): PersonAddPrototype {
  const { isAdmin, elsewhereDemo } = usePrototype();
  const elsewhereId = useElsewhereId();
  const [added, setAdded] = useState<AddedMinistry[]>([]);
  const all = useMinistryList({ enabled: true }).data?.ministries ?? [];
  const open = all.filter(
    (x) =>
      !person.ministries.some((y) => y.ministryId === x.id) &&
      !added.some((y) => y.ministryId === x.id),
  );
  // shortcut: a leader's own Ministry is faked as the first one available; the real read narrows to led Ministries.
  const ministries: RoleOption[] = (isAdmin ? open : open.slice(0, 1)).map(
    ({ id, name }) => ({ id, name }),
  );
  const self = Boolean(person.churchAccess?.isSelf);
  const elsewhere = elsewhereDemo || person.id === elsewhereId;
  const onAdded = (next: AddedMinistry) => {
    setAdded((current) => [...current, next]);
    announce({
      name: person.name,
      ministry: next.ministryName,
      self,
      onUndo: () =>
        setAdded((current) =>
          current.filter((x) => x.ministryId !== next.ministryId),
        ),
    });
  };
  return {
    headerAction: elsewhere ? null : ministries.length > 0 ? (
      <PersonAddDialog
        person={person}
        ministries={ministries}
        isAdmin={isAdmin}
        onAdded={onAdded}
      />
    ) : (
      <span className="text-muted-foreground text-sm">
        {isAdmin
          ? 'Já está em todos os ministérios.'
          : 'Já está no ministério que você lidera.'}
      </span>
    ),
    addedCards: added.map((x) => (
      <li key={x.ministryId} className="surface-panel space-y-2 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-medium">{x.ministryName}</h3>
          <Badge variant="outline">{LEVEL_LABEL[x.level]}</Badge>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Funções:</span>
          {x.roles.length === 0 ? (
            <span className="text-muted-foreground">Sem função</span>
          ) : (
            x.roles.map((role) => (
              <Badge key={role.id} variant="secondary">
                {role.name}
              </Badge>
            ))
          )}
        </div>
      </li>
    )),
    afterList: elsewhere ? <ElsewhereNotice name={person.name} /> : null,
    switcher: <PrototypeSwitcher variants={VARIANTS} states={STATES} />,
  };
}
