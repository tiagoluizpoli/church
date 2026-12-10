// PROTOTYPE (#1497 Granting Access Roles): this tab is replaced on prototype/1497-access-roles only.
// Grants live in memory (access-roles.prototype.ts); nothing here reaches the server.
import { Crown, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { PrototypeSwitcher } from '@/components/prototype-switcher';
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
  accessActions,
  canGrant,
  canRevoke,
  grantsOf,
  hasGrant,
  isKidsMinistry,
  ROLES,
  roleOf,
  SWITCHER,
  useAccessOverlay,
  useTransferMode,
  useViewer,
} from '@/features/people/access-roles.prototype';
import type {
  Grant,
  RoleKey,
} from '@/features/people/access-roles.prototype.types';
import type { MemberDetailProps } from '@/features/people/components/member-detail-page.types';
import { cn } from '@/lib/utils';

const SECTION =
  'flex flex-col gap-3 py-4 first:pt-0 last:pb-0 md:flex-row md:items-start md:justify-between md:gap-8';

export function PersonAccessTab({ person }: MemberDetailProps) {
  const state = useAccessOverlay();
  const viewer = useViewer();
  const mode = useTransferMode();
  const [granting, setGranting] = useState<{ ministryId?: string } | null>(
    null,
  );
  const [revoking, setRevoking] = useState<Grant | null>(null);
  const [transferring, setTransferring] = useState(false);
  const access = person.churchAccess;
  if (!access) return null;
  const isSelf = access.isSelf;
  const grants = grantsOf(
    {
      email: person.email,
      isAdmin: access.accessLevel === 'admin',
      ministries: person.ministries.map((m) => ({
        id: m.ministryId,
        name: m.ministryName,
        leader: m.ministryAccessLevel === 'leader',
      })),
    },
    state,
  );
  const isOwner = grants.some((g) => g.role === 'owner');
  const churchGrants = grants.filter((g) => !g.ministryId);
  const chip = (g: Grant, label?: string) => (
    <Badge
      key={`${g.role}-${g.ministryId ?? ''}`}
      variant={g.role === 'owner' ? 'default' : 'secondary'}
      className={cn(
        'gap-1',
        g.role === 'owner' && 'bg-amber-100 text-amber-900',
      )}
    >
      {g.role === 'owner' ? <Crown /> : null}
      {label ?? roleOf(g.role).name}
      {canRevoke(viewer, g, isSelf) ? (
        <button
          type="button"
          aria-label={`Tirar ${roleOf(g.role).name}`}
          onClick={() => setRevoking(g)}
          className="-mr-1 rounded-full p-0.5 hover:bg-black/10"
        >
          <X />
        </button>
      ) : null}
    </Badge>
  );

  return (
    <div className="surface-panel workspace-panel-lg divide-y divide-border">
      <section aria-labelledby="person-access-roles" className={SECTION}>
        <div className="min-w-0 max-w-[60ch] flex-1 space-y-3">
          <div className="space-y-1">
            <h2 id="person-access-roles" className="workspace-section-title">
              Perfis de acesso
            </h2>
            <p className="text-muted-foreground text-sm">
              {isSelf
                ? 'Você não muda os próprios perfis; só pode largar um que tenha.'
                : 'O que esta pessoa pode fazer além de participar. Os perfis se somam.'}
            </p>
          </div>
          <dl className="space-y-3 text-sm">
            <div className="grid gap-1 sm:grid-cols-[9rem_1fr]">
              <dt className="text-muted-foreground">Na igreja toda</dt>
              <dd className="flex flex-wrap gap-1.5">
                {churchGrants.length ? (
                  churchGrants.map((g) => chip(g))
                ) : (
                  <span className="text-muted-foreground">Nenhum</span>
                )}
              </dd>
            </div>
            {person.ministries.map((ministry) => {
              const here = grants.filter(
                (g) => g.ministryId === ministry.ministryId,
              );
              return (
                <div
                  key={ministry.ministryId}
                  className="grid gap-1 sm:grid-cols-[9rem_1fr]"
                >
                  <dt className="truncate text-muted-foreground">
                    {ministry.ministryName}
                  </dt>
                  <dd className="flex flex-wrap items-center gap-1.5">
                    {here.map((g) => chip(g))}
                    <Badge
                      variant="outline"
                      className="text-muted-foreground"
                      title="Automático: faz parte do ministério"
                    >
                      Voluntário
                    </Badge>
                    {isSelf ? null : (
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        aria-label={`Dar perfil em ${ministry.ministryName}`}
                        onClick={() =>
                          setGranting({ ministryId: ministry.ministryId })
                        }
                      >
                        <Plus />
                      </Button>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
          <p className="text-muted-foreground text-xs">
            Membro e Voluntário vêm sozinhos, de fazer parte da igreja e dos
            ministérios. Perfil de ministério só para quem faz parte dele: use a
            aba Ministérios para adicionar a pessoa antes.
          </p>
        </div>
        {isSelf ? null : (
          <div className="shrink-0">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setGranting({})}
            >
              <Plus /> Dar perfil
            </Button>
          </div>
        )}
      </section>

      <OwnershipSection
        isOwner={isOwner}
        isSelf={isSelf}
        canTransfer={viewer.isOwner}
        pendingHere={state.pending?.toEmail === person.email}
        pendingElsewhere={
          state.pending && state.pending.toEmail !== person.email
            ? state.pending.toName
            : null
        }
        name={person.name}
        onTransfer={() => setTransferring(true)}
      />

      <GrantDialog
        open={granting !== null}
        initialMinistryId={granting?.ministryId}
        person={person}
        grants={grants}
        onClose={() => setGranting(null)}
      />
      <RevokeDialog
        grant={revoking}
        name={person.name}
        isSelf={isSelf}
        onClose={() => setRevoking(null)}
      />
      <TransferDialog
        open={transferring}
        mode={mode}
        to={{ email: person.email, name: person.name }}
        onClose={() => setTransferring(false)}
      />
      <PrototypeSwitcher {...SWITCHER} />
    </div>
  );
}

function OwnershipSection({
  isOwner,
  isSelf,
  canTransfer,
  pendingHere,
  pendingElsewhere,
  name,
  onTransfer,
}: {
  isOwner: boolean;
  isSelf: boolean;
  canTransfer: boolean;
  pendingHere: boolean;
  pendingElsewhere: string | null;
  name: string;
  onTransfer: () => void;
}) {
  // Shown on the Owner's own page and, to the Owner, on everyone else's.
  if (!isOwner && !canTransfer) return null;
  if (isOwner && !isSelf && !canTransfer) return null;
  return (
    <section aria-labelledby="person-ownership" className={SECTION}>
      <div className="min-w-0 max-w-[60ch] space-y-1">
        <h2 id="person-ownership" className="workspace-section-title">
          Dono da igreja
        </h2>
        <p className="text-muted-foreground text-sm">
          {isOwner
            ? isSelf
              ? 'Você é o dono: pode tudo, inclusive o financeiro. Para sair da igreja, passe a posse antes, pela página da pessoa que vai receber.'
              : `${name} é o dono da igreja.`
            : pendingHere
              ? `Aguardando ${name} aceitar a posse. Até lá, nada muda e você pode cancelar.`
              : pendingElsewhere
                ? `Há um pedido de posse aguardando ${pendingElsewhere}. Cancele aquele antes de pedir outro.`
                : `Você pode passar a posse da igreja para ${name}. Você vira administrador.`}
        </p>
      </div>
      {!isOwner && canTransfer ? (
        <div className="flex shrink-0 gap-2">
          {pendingHere ? (
            <>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  accessActions.acceptTransfer();
                  toast.success(
                    `(simulação) ${name} aceitou. Você agora é administrador.`,
                  );
                }}
              >
                Simular aceite
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={accessActions.cancelTransfer}
              >
                Cancelar pedido
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              variant="outline"
              disabled={Boolean(pendingElsewhere)}
              onClick={onTransfer}
            >
              Passar a posse
            </Button>
          )}
        </div>
      ) : null}
    </section>
  );
}

function GrantDialog({
  open,
  initialMinistryId,
  person,
  grants,
  onClose,
}: {
  open: boolean;
  initialMinistryId?: string;
  person: MemberDetailProps['person'];
  grants: Grant[];
  onClose: () => void;
}) {
  const viewer = useViewer();
  const [role, setRole] = useState<RoleKey | undefined>();
  const [ministryId, setMinistryId] = useState<string | undefined>();
  const [seenOpen, setSeenOpen] = useState(false);
  // Reset on each open; a ministry "+" preselects that Ministry.
  if (open !== seenOpen) {
    setSeenOpen(open);
    if (open) {
      setRole(initialMinistryId ? 'leader' : undefined);
      setMinistryId(initialMinistryId);
    }
  }
  const def = role ? roleOf(role) : undefined;
  const ministries = person.ministries.filter(
    (m) => role !== 'checkin' || isKidsMinistry(m.ministryName),
  );
  const target = def?.scope === 'ministry' ? ministryId : undefined;
  const already =
    role !== undefined && hasGrant(grants, { role, ministryId: target });
  const ready = def && (def.scope === 'church' || ministryId) && !already;
  const roles = ROLES.filter(
    (r) =>
      r.key !== 'owner' &&
      (r.key !== 'checkin' ||
        person.ministries.some((m) => isKidsMinistry(m.ministryName))),
  );
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? null : onClose())}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="text-base">
            Dar perfil a {person.name}
          </DialogTitle>
          <DialogDescription>
            Soma ao que a pessoa já pode fazer.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="grid gap-5 md:grid-cols-[1.4fr_1fr]">
          <div className="space-y-2">
            <p className="font-medium text-sm">Perfil</p>
            {roles.map((r) => {
              const allowed = canGrant(viewer, r.key);
              return (
                <OptionButton
                  key={r.key}
                  active={role === r.key}
                  disabled={!allowed}
                  onClick={() => {
                    setRole(r.key);
                    if (r.scope === 'church') setMinistryId(undefined);
                  }}
                  title={r.name}
                  meta={r.module}
                  hint={allowed ? r.allows : 'Só o dono pode dar.'}
                />
              );
            })}
          </div>
          <div className="space-y-2">
            <p className="font-medium text-sm">Onde</p>
            {!def ? (
              <p className="text-muted-foreground text-sm">
                Escolha um perfil.
              </p>
            ) : def.scope === 'church' ? (
              <p className="text-sm">Na igreja toda.</p>
            ) : ministries.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                {person.name} não faz parte de nenhum ministério onde caiba esse
                perfil.
              </p>
            ) : (
              ministries.map((m) => (
                <OptionButton
                  key={m.ministryId}
                  active={ministryId === m.ministryId}
                  onClick={() => setMinistryId(m.ministryId)}
                  title={m.ministryName}
                />
              ))
            )}
          </div>
        </DialogBody>
        <DialogFooter className="items-center">
          {already ? (
            <span className="mr-auto text-muted-foreground text-xs">
              {person.name} já tem esse perfil aí.
            </span>
          ) : null}
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={!ready}
            onClick={() => {
              if (!role) return;
              const ministry = person.ministries.find(
                (m) => m.ministryId === target,
              );
              accessActions.grant({
                email: person.email,
                role,
                ministryId: target,
                ministryName: ministry?.ministryName,
              });
              toast.success(
                `${person.name} agora é ${roleOf(role).name}${ministry ? ` em ${ministry.ministryName}` : ''}.`,
              );
              onClose();
            }}
          >
            Dar perfil
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function OptionButton({
  active,
  disabled,
  onClick,
  title,
  meta,
  hint,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  title: string;
  meta?: string;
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
      <span className="flex items-center justify-between gap-2">
        <span className="font-medium">{title}</span>
        {meta ? (
          <span className="text-muted-foreground text-xs">{meta}</span>
        ) : null}
      </span>
      {hint ? (
        <span className="block text-muted-foreground text-xs">{hint}</span>
      ) : null}
    </button>
  );
}

function RevokeDialog({
  grant,
  name,
  isSelf,
  onClose,
}: {
  grant: Grant | null;
  name: string;
  isSelf: boolean;
  onClose: () => void;
}) {
  if (!grant) return null;
  const role = roleOf(grant.role);
  const where = grant.ministryName ? ` em ${grant.ministryName}` : '';
  return (
    <AlertDialog open onOpenChange={(o) => (o ? null : onClose())}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {isSelf
              ? `Largar ${role.name}${where}?`
              : `Tirar ${role.name}${where} de ${name}?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {isSelf
              ? 'Você deixa de poder o que esse perfil permite, e só outra pessoa pode te dar de novo.'
              : `${name} deixa de poder o que esse perfil permite e continua com os outros.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              accessActions.revoke(grant);
              toast.success(
                isSelf ? `Você largou ${role.name}.` : `${role.name} tirado.`,
              );
              onClose();
            }}
          >
            {isSelf ? 'Largar' : 'Tirar'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function TransferDialog({
  open,
  mode,
  to,
  onClose,
}: {
  open: boolean;
  mode: string;
  to: { email: string; name: string };
  onClose: () => void;
}) {
  const [typed, setTyped] = useState('');
  const firstName = to.name.split(' ')[0];
  const close = () => {
    setTyped('');
    onClose();
  };
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? null : close())}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="text-base">
            Passar a posse da igreja para {to.name}?
          </DialogTitle>
          <DialogDescription>A igreja só tem um dono.</DialogDescription>
        </DialogHeader>
        <DialogBody className="grid gap-6 md:grid-cols-2">
          <div className="space-y-2 text-sm">
            <p className="font-medium">{to.name}</p>
            <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
              <li>Passa a poder tudo, inclusive o financeiro.</li>
              <li>É quem passa a posse de novo, se precisar.</li>
              {mode === 'accept' ? (
                <li>Recebe um aviso e precisa aceitar.</li>
              ) : null}
            </ul>
          </div>
          <div className="space-y-2 text-sm">
            <p className="font-medium">Você</p>
            <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
              <li>Vira administrador e mantém os outros perfis que tem.</li>
              <li>Deixa de ver faturas, a não ser que tenha Financeiro.</li>
              {mode === 'accept' ? (
                <li>
                  Continua dono até a pessoa aceitar; pode cancelar antes.
                </li>
              ) : (
                <li>Vale na hora; não dá para desfazer sozinho.</li>
              )}
            </ul>
          </div>
          <div className="space-y-1 text-sm md:col-span-2">
            <p>
              Para confirmar, escreva <strong>{firstName}</strong>
            </p>
            <Input
              aria-label="Nome de quem recebe"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              className="md:w-64"
            />
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            Cancelar
          </Button>
          <Button
            variant="destructive"
            disabled={typed.trim() !== firstName}
            onClick={() => {
              accessActions.transfer(to, mode);
              toast.success(
                mode === 'accept'
                  ? `Pedido enviado para ${to.name}.`
                  : `${to.name} agora é o dono. Você é administrador.`,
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
