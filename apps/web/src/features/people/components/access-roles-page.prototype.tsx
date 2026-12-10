// PROTOTYPE (#1497 Granting Access Roles): throwaway, lives only on prototype/1497-access-roles.
// Three variants of the Church's Access Roles page, switchable via ?variant= (A by person, B by role, C grid);
// ?state= picks who is looking (Owner or Admin) and ?transfer= how ownership is handed on. In-memory only.
import { useSearch } from '@tanstack/react-router';
import { Crown, Plus, ShieldCheck, Undo2, X } from 'lucide-react';
import * as React from 'react';
import { toast } from 'sonner';
import {
  PrototypeSwitcher,
  usePrototypeParams,
} from '@/components/prototype-switcher';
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DataTable } from '@/components/ui/data-table';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import {
  CHURCH_NAME,
  canGrant,
  canRevoke,
  INITIAL_GRANTS,
  MINISTRIES,
  ministryOf,
  PEOPLE,
  personOf,
  ROLES,
  roleOf,
  scopeLabel,
  VIEWERS,
} from '@/features/people/access-roles.prototype.fixtures';
import type {
  AccessStore,
  Grant,
  GrantChipProps,
  GrantDialogProps,
  GrantDialogTarget,
  OwnershipPanelProps,
  PendingTransfer,
  Person,
  PersonGrantsProps,
  PersonIdProps,
  RevokeDialogProps,
  RoleKey,
  TransferDialogProps,
  VariantProps,
} from '@/features/people/access-roles.prototype.types';
import { cn } from '@/lib/utils';

const VARIANTS = [
  { key: 'A', name: 'Por pessoa' },
  { key: 'B', name: 'Por perfil' },
  { key: 'C', name: 'Quadro' },
];
const STATES = [
  { key: 'owner', name: 'Vendo como dono' },
  { key: 'admin', name: 'Vendo como admin' },
];
const TRANSFER_MODES = {
  param: 'transfer',
  options: [
    { key: 'direct', name: 'Posse: na hora' },
    { key: 'accept', name: 'Posse: com aceite' },
  ],
};

function useAccessStore(): AccessStore {
  const [grants, setGrants] = React.useState<Grant[]>(INITIAL_GRANTS);
  const [ownerId, setOwnerId] = React.useState('tiago');
  const [pendingTransfer, setPending] = React.useState<PendingTransfer | null>(
    null,
  );
  const handOver = (from: string, to: string) => {
    setOwnerId(to);
    // The previous Owner keeps their other grants and becomes an Admin.
    setGrants((all) =>
      all.some((g) => g.personId === from && g.role === 'admin')
        ? all
        : [...all, { id: crypto.randomUUID(), personId: from, role: 'admin' }],
    );
    setPending(null);
  };
  return {
    grants,
    ownerId,
    pendingTransfer,
    grant: (input) =>
      setGrants((all) => [...all, { ...input, id: crypto.randomUUID() }]),
    revoke: (grantId) =>
      setGrants((all) => all.filter((g) => g.id !== grantId)),
    transfer: (to, mode) =>
      mode === 'accept'
        ? setPending({ toPersonId: to, sentAt: 'agora' })
        : handOver(ownerId, to),
    cancelTransfer: () => setPending(null),
    acceptTransfer: () =>
      pendingTransfer && handOver(ownerId, pendingTransfer.toPersonId),
  };
}

export function AccessRolesPagePrototype() {
  const params = usePrototypeParams({ variants: VARIANTS, states: STATES });
  const store = useAccessStore();
  const base = VIEWERS[params.state] ?? VIEWERS.owner;
  // After a transfer the old Owner keeps looking, now as an Admin.
  const viewer = { ...base, isOwner: store.ownerId === base.personId };
  const [grantTarget, setGrantTarget] =
    React.useState<GrantDialogTarget | null>(null);
  const [revoking, setRevoking] = React.useState<Grant | null>(null);
  const search = useSearch({ strict: false }) as Record<string, unknown>;
  const transferMode =
    typeof search.transfer === 'string' ? search.transfer : null;
  const variantProps: VariantProps = {
    store,
    viewer,
    onGrant: setGrantTarget,
    onRevoke: setRevoking,
  };
  return (
    <WorkspacePage>
      <WorkspaceIntroPanel
        title="Perfis de acesso"
        description="Quem pode fazer o quê na igreja. Cada perfil junta o que uma pessoa precisa para uma tarefa; dá para ter mais de um. Membro e Voluntário vêm sozinhos, de fazer parte da igreja e dos ministérios."
      />
      <OwnershipPanel
        store={store}
        viewer={viewer}
        mode={transferMode ?? 'direct'}
      />
      {params.variant === 'A' ? <ByPersonVariant {...variantProps} /> : null}
      {params.variant === 'B' ? <ByRoleVariant {...variantProps} /> : null}
      {params.variant === 'C' ? <GridVariant {...variantProps} /> : null}
      <GrantDialog
        target={grantTarget}
        store={store}
        viewer={viewer}
        onClose={() => setGrantTarget(null)}
      />
      <RevokeDialog
        grant={revoking}
        store={store}
        viewer={viewer}
        onClose={() => setRevoking(null)}
      />
      <PrototypeSwitcher
        variants={VARIANTS}
        states={STATES}
        extras={[TRANSFER_MODES]}
      />
    </WorkspacePage>
  );
}

// ─── Ownership ──────────────────────────────────────────────────────────────

function OwnershipPanel({ store, viewer, mode }: OwnershipPanelProps) {
  const [open, setOpen] = React.useState(false);
  const owner = personOf(store.ownerId);
  const pending = store.pendingTransfer;
  return (
    <section className="surface-panel workspace-panel-lg flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <Crown className="mt-0.5 size-5 shrink-0 text-amber-600" />
        <div className="min-w-0 space-y-0.5">
          <p className="font-medium text-sm">
            Dono da igreja: {owner.name}
            {owner.id === viewer.personId ? ' (você)' : ''}
          </p>
          <p className="text-muted-foreground text-sm">
            {pending
              ? `Aguardando ${personOf(pending.toPersonId).name} aceitar a posse. Até lá, nada muda.`
              : viewer.isOwner
                ? 'Você pode tudo, inclusive o financeiro. Para sair da igreja, passe a posse antes.'
                : 'O dono pode tudo e é o único que passa a posse para outra pessoa.'}
          </p>
        </div>
      </div>
      {viewer.isOwner ? (
        <div className="flex shrink-0 gap-2">
          {pending ? (
            <>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  store.acceptTransfer();
                  toast.success(
                    `(simulação) ${personOf(pending.toPersonId).name} aceitou. Você agora é administrador.`,
                  );
                }}
              >
                Simular aceite
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={store.cancelTransfer}
              >
                Cancelar pedido
              </Button>
            </>
          ) : (
            <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
              Passar a posse
            </Button>
          )}
        </div>
      ) : null}
      <TransferDialog
        open={open}
        store={store}
        mode={mode}
        onClose={() => setOpen(false)}
      />
    </section>
  );
}

function TransferDialog({ open, store, mode, onClose }: TransferDialogProps) {
  const [to, setTo] = React.useState<string | null>(null);
  const [typed, setTyped] = React.useState('');
  const close = () => {
    setTo(null);
    setTyped('');
    onClose();
  };
  const candidates = PEOPLE.filter((p) => p.id !== store.ownerId);
  const chosen = to ? personOf(to) : null;
  const ready = chosen && typed.trim() === CHURCH_NAME;
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? null : close())}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="text-base">
            Passar a posse da igreja
          </DialogTitle>
          <DialogDescription>
            A igreja só tem um dono. Quem recebe passa a poder tudo, inclusive o
            financeiro e passar a posse de novo.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="grid gap-6 md:grid-cols-[1fr_1.2fr]">
          <div className="space-y-2">
            <p className="font-medium text-sm">Para quem?</p>
            <ul className="max-h-72 space-y-1 overflow-y-auto">
              {candidates.map((person) => (
                <li key={person.id}>
                  <button
                    type="button"
                    onClick={() => setTo(person.id)}
                    className={cn(
                      'w-full rounded-md border px-3 py-2 text-left text-sm hover:bg-muted',
                      to === person.id && 'border-primary bg-primary/5',
                    )}
                  >
                    <span className="font-medium">{person.name}</span>
                    <span className="ml-2 text-muted-foreground text-xs">
                      {personRoleSummary(store, person.id)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="space-y-4 text-sm">
            <p className="font-medium">O que muda</p>
            <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
              <li>
                {chosen ? chosen.name : 'A pessoa escolhida'} vira dona da
                igreja.
              </li>
              <li>
                Você vira administrador e mantém os outros perfis que já tem.
                Deixa de ver faturas, a não ser que tenha Financeiro.
              </li>
              <li>Só a nova dona pode devolver a posse.</li>
              {mode === 'accept' ? (
                <li>
                  {chosen ? chosen.name : 'A pessoa'} recebe um aviso e precisa
                  aceitar. Até aceitar, você continua dono e pode cancelar.
                </li>
              ) : (
                <li>Vale na hora; não precisa que a pessoa aceite.</li>
              )}
            </ul>
            <div className="block space-y-1">
              <span>
                Para confirmar, escreva <strong>{CHURCH_NAME}</strong>
              </span>
              <Input
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                placeholder={CHURCH_NAME}
                aria-label="Nome da igreja"
              />
            </div>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            Cancelar
          </Button>
          <Button
            variant="destructive"
            disabled={!ready}
            onClick={() => {
              if (!chosen) return;
              store.transfer(chosen.id, mode);
              toast.success(
                mode === 'accept'
                  ? `Pedido enviado para ${chosen.name}.`
                  : `${chosen.name} agora é dona da igreja. Você é administrador.`,
              );
              close();
            }}
          >
            {mode === 'accept' ? 'Enviar pedido' : 'Passar a posse'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Shared pieces ──────────────────────────────────────────────────────────

function grantsOf(store: AccessStore, personId: string) {
  return store.grants.filter((g) => g.personId === personId);
}

function personRoleSummary(store: AccessStore, personId: string) {
  const names = grantsOf(store, personId).map((g) =>
    g.ministryId
      ? `${roleOf(g.role).name} · ${ministryOf(g.ministryId).name}`
      : roleOf(g.role).name,
  );
  if (store.ownerId === personId) names.unshift('Dono');
  return names.length ? names.join(', ') : 'Só membro';
}

function GrantChip({ grant, removable, onRevoke, showScope }: GrantChipProps) {
  const role = roleOf(grant.role);
  return (
    <Badge
      variant={grant.role === 'finance' ? 'default' : 'secondary'}
      className="gap-1 pr-1"
    >
      {role.name}
      {showScope && grant.ministryId
        ? ` · ${ministryOf(grant.ministryId).name}`
        : ''}
      {removable ? (
        <button
          type="button"
          aria-label={`Tirar ${role.name}`}
          onClick={() => onRevoke(grant)}
          className="rounded-full p-0.5 hover:bg-black/10"
        >
          <X className="size-3" />
        </button>
      ) : null}
    </Badge>
  );
}

function AutoChips({ personId }: PersonIdProps) {
  const person = personOf(personId);
  return (
    <>
      <Badge variant="outline" className="text-muted-foreground">
        Membro
      </Badge>
      {person.ministries.map((id) => (
        <Badge key={id} variant="outline" className="text-muted-foreground">
          Voluntário · {ministryOf(id).name}
        </Badge>
      ))}
    </>
  );
}

// ─── A · Por pessoa ────────────────────────────────────────────────────────

function ByPersonVariant(props: VariantProps) {
  const { store } = props;
  const [selected, setSelected] = React.useState('carla');
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_26rem]">
      <section className="surface-panel workspace-panel-lg">
        <DataTable<Person>
          aria-label="Pessoas e perfis"
          columns={[
            { id: 'name', name: 'Pessoa', isRowHeader: true },
            { id: 'roles', name: 'Perfis' },
            { id: 'actions', name: 'Ações' },
          ]}
          items={PEOPLE}
          dependencies={[store.grants, store.ownerId, selected]}
          rowId={({ item }) => item.id}
          rowClassName={({ item }) =>
            item.id === selected ? 'bg-primary/5' : undefined
          }
          renderCell={({ item, column }) =>
            column.id === 'name' ? (
              <span className="font-medium">{item.name}</span>
            ) : (
              <span className="text-muted-foreground text-sm">
                {personRoleSummary(store, item.id)}
              </span>
            )
          }
          renderMobileCard={({ item }) => (
            <div>
              <p className="font-medium">{item.name}</p>
              <p className="text-muted-foreground text-sm">
                {personRoleSummary(store, item.id)}
              </p>
            </div>
          )}
          rowActions={({ item }) => (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setSelected(item.id)}
            >
              Ver perfis
            </Button>
          )}
        />
      </section>
      <PersonGrants {...props} personId={selected} />
    </div>
  );
}

/** Also the shape the person page's Acesso tab would take. */
function PersonGrants({
  store,
  viewer,
  onGrant,
  onRevoke,
  personId,
}: PersonGrantsProps) {
  const person = personOf(personId);
  const mine = grantsOf(store, personId);
  const isSelf = personId === viewer.personId;
  const churchGrants = mine.filter((g) => !g.ministryId);
  return (
    <section className="surface-panel workspace-panel-lg space-y-5 xl:sticky xl:top-4 xl:self-start">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-lg">{person.name}</h2>
          <p className="text-muted-foreground text-sm">{person.email}</p>
        </div>
        {isSelf ? (
          <Badge variant="outline">Você</Badge>
        ) : (
          <Button size="sm" onClick={() => onGrant({ personId })}>
            <Plus /> Dar perfil
          </Button>
        )}
      </div>
      <div className="space-y-2">
        <h3 className="workspace-section-title">Na igreja toda</h3>
        <div className="flex flex-wrap gap-1.5">
          {store.ownerId === personId ? (
            <Badge className="gap-1 bg-amber-100 text-amber-900">
              <Crown className="size-3" /> Dono
            </Badge>
          ) : null}
          {churchGrants.map((g) => (
            <GrantChip
              key={g.id}
              grant={g}
              removable={canRevoke(viewer, g)}
              onRevoke={onRevoke}
            />
          ))}
          {churchGrants.length === 0 && store.ownerId !== personId ? (
            <span className="text-muted-foreground text-sm">Nenhum perfil</span>
          ) : null}
        </div>
      </div>
      <div className="space-y-2">
        <h3 className="workspace-section-title">Nos ministérios</h3>
        {person.ministries.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Não faz parte de nenhum ministério. Perfis de ministério só podem
            ser dados a quem faz parte dele.
          </p>
        ) : (
          <ul className="space-y-2">
            {person.ministries.map((id) => {
              const here = mine.filter((g) => g.ministryId === id);
              return (
                <li
                  key={id}
                  className="flex items-center justify-between gap-2 rounded-md border px-3 py-2"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 font-medium text-sm">
                      {ministryOf(id).name}
                    </span>
                    {here.map((g) => (
                      <GrantChip
                        key={g.id}
                        grant={g}
                        removable={canRevoke(viewer, g)}
                        onRevoke={onRevoke}
                      />
                    ))}
                    {here.length === 0 ? (
                      <span className="text-muted-foreground text-xs">
                        só voluntário
                      </span>
                    ) : null}
                  </div>
                  {isSelf ? null : (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Dar perfil em ${ministryOf(id).name}`}
                      onClick={() => onGrant({ personId, ministryId: id })}
                    >
                      <Plus />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="space-y-2">
        <h3 className="workspace-section-title">Automáticos</h3>
        <div className="flex flex-wrap gap-1.5">
          <AutoChips personId={personId} />
        </div>
        <p className="text-muted-foreground text-xs">
          Vêm de fazer parte da igreja e dos ministérios; não se dão nem se
          tiram aqui.
        </p>
      </div>
      {isSelf ? (
        <p className="text-muted-foreground text-xs">
          Você não muda os próprios perfis; só pode largar um que tenha.
        </p>
      ) : null}
    </section>
  );
}

// ─── B · Por perfil ────────────────────────────────────────────────────────

function ByRoleVariant({ store, viewer, onGrant, onRevoke }: VariantProps) {
  const modules = [...new Set(ROLES.map((r) => r.module))];
  return (
    <div className="space-y-4">
      {modules.map((module) => (
        <section
          key={module}
          className="surface-panel workspace-panel-lg space-y-4"
        >
          <div className="flex items-center gap-2">
            <h2 className="font-semibold text-lg">{module}</h2>
            {module === 'Kids' ? (
              <Badge variant="outline">Módulo pago · ligado</Badge>
            ) : null}
          </div>
          <div className="divide-y divide-border">
            {ROLES.filter((r) => r.module === module && r.key !== 'owner').map(
              (role) => (
                <div
                  key={role.key}
                  className="grid gap-3 py-4 first:pt-0 last:pb-0 lg:grid-cols-[18rem_1fr]"
                >
                  <div className="space-y-1">
                    <p className="flex items-center gap-2 font-medium">
                      {role.name}
                      <Badge variant="outline" className="font-normal">
                        {role.scope === 'church'
                          ? 'Igreja toda'
                          : 'Por ministério'}
                      </Badge>
                    </p>
                    <p className="text-muted-foreground text-sm">
                      {role.allows}
                    </p>
                  </div>
                  {role.scope === 'church' ? (
                    <HolderRow
                      grants={store.grants.filter((g) => g.role === role.key)}
                      canAdd={canGrant(viewer, role.key)}
                      viewer={viewer}
                      onAdd={() => onGrant({ role: role.key })}
                      onRevoke={onRevoke}
                    />
                  ) : (
                    <ul className="space-y-2">
                      {MINISTRIES.filter(
                        (m) => !role.onlyIn || role.onlyIn.includes(m.id),
                      ).map((ministry) => (
                        <li
                          key={ministry.id}
                          className="grid grid-cols-[7rem_1fr] items-center gap-2"
                        >
                          <span className="text-muted-foreground text-sm">
                            {ministry.name}
                          </span>
                          <HolderRow
                            grants={store.grants.filter(
                              (g) =>
                                g.role === role.key &&
                                g.ministryId === ministry.id,
                            )}
                            canAdd={canGrant(viewer, role.key)}
                            viewer={viewer}
                            onAdd={() =>
                              onGrant({
                                role: role.key,
                                ministryId: ministry.id,
                              })
                            }
                            onRevoke={onRevoke}
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ),
            )}
          </div>
        </section>
      ))}
      <section className="surface-panel workspace-panel-lg space-y-1">
        <h2 className="font-semibold">Automáticos</h2>
        <p className="text-muted-foreground text-sm">
          <strong>Membro</strong>: todo mundo que faz parte da igreja (
          {PEOPLE.length} pessoas). <strong>Voluntário</strong>: quem faz parte
          de um ministério. Não se dão nem se tiram aqui.
        </p>
      </section>
    </div>
  );
}

function HolderRow({
  grants,
  canAdd,
  viewer,
  onAdd,
  onRevoke,
}: {
  grants: Grant[];
  canAdd: boolean;
  viewer: VariantProps['viewer'];
  onAdd: () => void;
  onRevoke: (grant: Grant) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {grants.map((g) => (
        <Badge key={g.id} variant="secondary" className="gap-1 pr-1">
          {personOf(g.personId).name}
          {canRevoke(viewer, g) ? (
            <button
              type="button"
              aria-label={`Tirar de ${personOf(g.personId).name}`}
              onClick={() => onRevoke(g)}
              className="rounded-full p-0.5 hover:bg-black/10"
            >
              <X className="size-3" />
            </button>
          ) : null}
        </Badge>
      ))}
      {grants.length === 0 ? (
        <span className="text-muted-foreground text-sm">Ninguém</span>
      ) : null}
      {canAdd ? (
        <Button size="xs" variant="ghost" onClick={onAdd}>
          <Plus /> Adicionar
        </Button>
      ) : (
        <span className="text-muted-foreground text-xs">só o dono dá</span>
      )}
    </div>
  );
}

// ─── C · Quadro ────────────────────────────────────────────────────────────

type Change = { personId: string; role: RoleKey; ministryId?: string };
const changeKey = (c: Change) =>
  `${c.personId}:${c.role}:${c.ministryId ?? ''}`;

function GridVariant({ store, viewer }: VariantProps) {
  const [changes, setChanges] = React.useState<Change[]>([]);
  const held = (c: Change) =>
    store.grants.some(
      (g) =>
        g.personId === c.personId &&
        g.role === c.role &&
        g.ministryId === c.ministryId,
    );
  const pending = (c: Change) =>
    changes.some((x) => changeKey(x) === changeKey(c));
  const shown = (c: Change) => held(c) !== pending(c);
  const toggle = (c: Change) =>
    setChanges((all) =>
      pending(c)
        ? all.filter((x) => changeKey(x) !== changeKey(c))
        : [...all, c],
    );
  const editable = (c: Change) =>
    c.personId !== viewer.personId
      ? canGrant(viewer, c.role)
      : held(c) && !pending(c); // self: only drop
  const save = () => {
    for (const c of changes) {
      const existing = store.grants.find(
        (g) =>
          g.personId === c.personId &&
          g.role === c.role &&
          g.ministryId === c.ministryId,
      );
      if (existing) store.revoke(existing.id);
      else store.grant(c);
    }
    toast.success(`${changes.length} mudanças salvas.`);
    setChanges([]);
  };
  const cell = (c: Change, label?: string) => (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded px-1 text-xs',
        pending(c) && 'bg-amber-100 ring-1 ring-amber-400',
        !editable(c) && 'opacity-50',
      )}
    >
      <Checkbox
        checked={shown(c)}
        disabled={!editable(c)}
        onCheckedChange={() => toggle(c)}
        aria-label={`${roleOf(c.role).name} — ${personOf(c.personId).name}`}
      />
      {label}
    </span>
  );
  return (
    <section className="surface-panel workspace-panel-lg space-y-3">
      <DataTable<Person>
        aria-label="Quadro de perfis"
        columns={[
          { id: 'name', name: 'Pessoa', isRowHeader: true },
          { id: 'admin', name: 'Administrador' },
          { id: 'finance', name: 'Financeiro' },
          ...MINISTRIES.map((m) => ({ id: m.id, name: m.name })),
        ]}
        items={PEOPLE}
        dependencies={[store.grants, store.ownerId, changes]}
        rowId={({ item }) => item.id}
        renderCell={({ item, column }) => {
          if (column.id === 'name')
            return (
              <span className="font-medium">
                {item.name}
                {store.ownerId === item.id ? (
                  <Crown className="ml-1.5 inline size-3.5 text-amber-600" />
                ) : null}
              </span>
            );
          if (store.ownerId === item.id)
            return <span className="text-muted-foreground text-xs">tudo</span>;
          if (column.id === 'admin' || column.id === 'finance')
            return cell({ personId: item.id, role: column.id });
          if (!item.ministries.includes(column.id))
            return <span className="text-muted-foreground text-xs">—</span>;
          return (
            <span className="flex flex-wrap gap-2">
              {cell(
                { personId: item.id, role: 'leader', ministryId: column.id },
                'Líder',
              )}
              {column.id === 'kids'
                ? cell(
                    {
                      personId: item.id,
                      role: 'checkin',
                      ministryId: column.id,
                    },
                    'Check-in',
                  )
                : null}
            </span>
          );
        }}
        renderMobileCard={({ item }) => (
          <div>
            <p className="font-medium">{item.name}</p>
            <p className="text-muted-foreground text-sm">
              {personRoleSummary(store, item.id)}
            </p>
          </div>
        )}
      />
      <p className="text-muted-foreground text-xs">
        “—” = não faz parte do ministério (perfil de ministério só para quem faz
        parte). Quem está num ministério já é Voluntário nele.
      </p>
      {changes.length ? (
        <div className="sticky bottom-16 flex items-center justify-between gap-3 rounded-lg border bg-background p-3 shadow-lg">
          <ul className="flex flex-wrap gap-1.5 text-xs">
            {changes.map((c) => (
              <li key={changeKey(c)}>
                <Badge variant={held(c) ? 'destructive' : 'secondary'}>
                  {held(c) ? 'Tirar' : 'Dar'} {roleOf(c.role).name}
                  {c.ministryId ? ` · ${ministryOf(c.ministryId).name}` : ''} —{' '}
                  {personOf(c.personId).name}
                </Badge>
              </li>
            ))}
          </ul>
          <div className="flex shrink-0 gap-2">
            <Button size="sm" variant="ghost" onClick={() => setChanges([])}>
              <Undo2 /> Desfazer
            </Button>
            <Button size="sm" onClick={save}>
              Salvar {changes.length}{' '}
              {changes.length === 1 ? 'mudança' : 'mudanças'}
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

// ─── Grant / revoke dialogs ────────────────────────────────────────────────

function GrantDialog({ target, store, viewer, onClose }: GrantDialogProps) {
  const [personId, setPersonId] = React.useState<string | undefined>();
  const [role, setRole] = React.useState<RoleKey | undefined>();
  const [ministryId, setMinistryId] = React.useState<string | undefined>();
  React.useEffect(() => {
    setPersonId(target?.personId);
    setRole(target?.role);
    setMinistryId(target?.ministryId);
  }, [target]);
  const def = role ? roleOf(role) : undefined;
  const person = personId ? personOf(personId) : undefined;
  const needsMinistry = def?.scope === 'ministry';
  const people = PEOPLE.filter(
    (p) => p.id !== viewer.personId && p.id !== store.ownerId,
  );
  const roles = ROLES.filter((r) => r.key !== 'owner');
  const duplicate =
    person &&
    role &&
    store.grants.some(
      (g) =>
        g.personId === person.id &&
        g.role === role &&
        g.ministryId === (needsMinistry ? ministryId : undefined),
    );
  const ready = person && role && (!needsMinistry || ministryId) && !duplicate;
  return (
    <Dialog open={target !== null} onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent className="sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle className="text-base">Dar perfil de acesso</DialogTitle>
          <DialogDescription>
            A pessoa passa a poder o que o perfil permite, somado ao que já tem.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="grid gap-5 md:grid-cols-3">
          <Column title="Pessoa">
            {people.map((p) => (
              <Option
                key={p.id}
                active={personId === p.id}
                onClick={() => setPersonId(p.id)}
                title={p.name}
                hint={personRoleSummary(store, p.id)}
              />
            ))}
          </Column>
          <Column title="Perfil">
            {roles.map((r) => (
              <Option
                key={r.key}
                active={role === r.key}
                disabled={!canGrant(viewer, r.key)}
                onClick={() => {
                  setRole(r.key);
                  if (r.scope === 'church') setMinistryId(undefined);
                }}
                title={`${r.name} · ${r.module}`}
                hint={
                  canGrant(viewer, r.key) ? r.allows : 'Só o dono pode dar.'
                }
              />
            ))}
          </Column>
          <Column title="Onde">
            {!def ? (
              <p className="text-muted-foreground text-sm">
                Escolha um perfil.
              </p>
            ) : def.scope === 'church' ? (
              <p className="text-sm">Na igreja toda.</p>
            ) : (
              MINISTRIES.filter(
                (m) => !def.onlyIn || def.onlyIn.includes(m.id),
              ).map((m) => {
                const member = person?.ministries.includes(m.id) ?? true;
                return (
                  <Option
                    key={m.id}
                    active={ministryId === m.id}
                    disabled={!member}
                    onClick={() => setMinistryId(m.id)}
                    title={m.name}
                    hint={
                      member
                        ? undefined
                        : `${person?.name} não faz parte; adicione ao ministério antes.`
                    }
                  />
                );
              })
            )}
          </Column>
        </DialogBody>
        <DialogFooter className="items-center">
          {duplicate ? (
            <span className="mr-auto text-muted-foreground text-xs">
              {person?.name} já tem esse perfil aí.
            </span>
          ) : null}
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={!ready}
            onClick={() => {
              if (!person || !role) return;
              store.grant({
                personId: person.id,
                role,
                ministryId: needsMinistry ? ministryId : undefined,
              });
              toast.success(
                `${person.name} agora é ${roleOf(role).name}${needsMinistry && ministryId ? ` em ${ministryOf(ministryId).name}` : ''}.`,
              );
              onClose();
            }}
          >
            <ShieldCheck /> Dar perfil
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Column({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-2">
      <p className="font-medium text-sm">{title}</p>
      <div className="max-h-80 space-y-1 overflow-y-auto">{children}</div>
    </div>
  );
}

function Option({
  active,
  disabled,
  onClick,
  title,
  hint,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  title: string;
  hint?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'w-full rounded-md border px-3 py-2 text-left text-sm hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50',
        active && 'border-primary bg-primary/5',
      )}
    >
      <span className="block font-medium">{title}</span>
      {hint ? (
        <span className="block text-muted-foreground text-xs">{hint}</span>
      ) : null}
    </button>
  );
}

function RevokeDialog({ grant, store, viewer, onClose }: RevokeDialogProps) {
  if (!grant) return null;
  const person = personOf(grant.personId);
  const role = roleOf(grant.role);
  const self = grant.personId === viewer.personId;
  const where = scopeLabel(grant);
  return (
    <AlertDialog open onOpenChange={(o) => (o ? null : onClose())}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {self
              ? `Largar ${role.name}?`
              : `Tirar ${role.name} de ${person.name}?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {self
              ? `Você deixa de poder: ${role.allows.toLowerCase()} Só outra pessoa pode te dar de novo.`
              : `${person.name} deixa de poder o que o perfil permite (${where}). Continua com os outros perfis.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              store.revoke(grant.id);
              toast.success(
                self ? `Você largou ${role.name}.` : `${role.name} tirado.`,
              );
              onClose();
            }}
          >
            {self ? 'Largar' : 'Tirar'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
