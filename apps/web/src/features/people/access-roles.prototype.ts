// PROTOTYPE (#1497 Granting Access Roles): throwaway, lives only on prototype/1497-access-roles.
// In-memory grants layered on the real people data; a reload resets them. Shared by the directory and the person page.
import { useSearch } from '@tanstack/react-router';
import { useSyncExternalStore } from 'react';
import type {
  AccessOverlay,
  AccessRoleDef,
  Grant,
  RealAccess,
  RoleKey,
  Viewer,
} from '@/features/people/access-roles.prototype.types';

/** The seeded ChurchAdmin you sign in as starts as the Owner. */
const SEED_OWNER = 'helena.duarte@igreja-semente.test';

export const ROLES: AccessRoleDef[] = [
  {
    key: 'owner',
    name: 'Dono',
    module: 'Núcleo',
    scope: 'church',
    allows: 'Pode tudo, inclusive o financeiro. Só um por igreja.',
  },
  {
    key: 'admin',
    name: 'Administrador',
    module: 'Núcleo',
    scope: 'church',
    allows:
      'Cuida de toda a igreja: pessoas, ministérios, calendário e módulos. Não vê faturas.',
  },
  {
    key: 'finance',
    name: 'Financeiro',
    module: 'Faturamento',
    scope: 'church',
    allows: 'Faturas, forma de pagamento e dados de cobrança.',
  },
  {
    key: 'leader',
    name: 'Líder',
    module: 'Núcleo',
    scope: 'ministry',
    allows:
      'Cuida do ministério: membros, funções e, com Escalas ligado, as escalas.',
  },
  {
    key: 'checkin',
    name: 'Operador de check-in',
    module: 'Kids',
    scope: 'ministry',
    allows: 'Faz a entrada e a saída das crianças.',
  },
];

export const roleOf = (key: RoleKey) =>
  ROLES.find((role) => role.key === key) as AccessRoleDef;

/** shortcut: Kids roles only where the seeded Ministry looks like a kids one; the real catalog asks the Kids Module. */
export const isKidsMinistry = (name: string) =>
  /kids|maternal|berç|infantil/i.test(name);

let overlay: AccessOverlay = {
  ownerEmail: SEED_OWNER,
  added: [],
  removed: [],
  pending: null,
};
const listeners = new Set<() => void>();
const set = (next: Partial<AccessOverlay>) => {
  overlay = { ...overlay, ...next };
  for (const listener of listeners) listener();
};

export function useAccessOverlay() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => overlay,
  );
}

const keyOf = (g: Grant) => `${g.email}|${g.role}|${g.ministryId ?? ''}`;

/** Today's admin and leader levels become grants (as the migration will), then the prototype's changes apply. */
export function grantsOf(real: RealAccess, state: AccessOverlay): Grant[] {
  const derived: Grant[] = [];
  // The seeded Owner's admin level is what became Owner; anyone else's is an Admin grant.
  if (real.isAdmin && real.email !== SEED_OWNER)
    derived.push({ email: real.email, role: 'admin' });
  for (const ministry of real.ministries)
    if (ministry.leader)
      derived.push({
        email: real.email,
        role: 'leader',
        ministryId: ministry.id,
        ministryName: ministry.name,
      });
  const removed = new Set(state.removed);
  const all = [
    ...derived,
    ...state.added.filter((g) => g.email === real.email),
  ];
  const grants = all.filter((g) => !removed.has(keyOf(g)));
  return state.ownerEmail === real.email
    ? [{ email: real.email, role: 'owner' }, ...grants]
    : grants;
}

export function hasGrant(grants: Grant[], probe: Omit<Grant, 'email'>) {
  return grants.some(
    (g) => g.role === probe.role && g.ministryId === probe.ministryId,
  );
}

export const accessActions = {
  grant: (g: Grant) =>
    set({
      added: [...overlay.added, g],
      removed: overlay.removed.filter((k) => k !== keyOf(g)),
    }),
  revoke: (g: Grant) =>
    set({
      added: overlay.added.filter((x) => keyOf(x) !== keyOf(g)),
      removed: [...overlay.removed, keyOf(g)],
    }),
  transfer: (to: { email: string; name: string }, mode: string) =>
    mode === 'accept'
      ? set({ pending: { toEmail: to.email, toName: to.name } })
      : handOver(to.email),
  cancelTransfer: () => set({ pending: null }),
  acceptTransfer: () => overlay.pending && handOver(overlay.pending.toEmail),
};

/** The previous Owner keeps their other grants and becomes an Admin. */
function handOver(toEmail: string) {
  const from = overlay.ownerEmail;
  set({
    ownerEmail: toEmail,
    pending: null,
    added: [...overlay.added, { email: from, role: 'admin' }],
  });
}

/** `?state=admin` looks at the page as an Admin who is not the Owner. */
export function useViewer(): Viewer {
  const search = useSearch({ strict: false }) as Record<string, unknown>;
  const state = useAccessOverlay();
  return {
    isOwner: search.state !== 'admin' && state.ownerEmail === SEED_OWNER,
  };
}

export function useTransferMode() {
  const search = useSearch({ strict: false }) as Record<string, unknown>;
  return search.transfer === 'accept' ? 'accept' : 'direct';
}

/** Who-grants-what from #1304: ownership is only transferred; Finance only the Owner grants. */
export function canGrant(viewer: Viewer, role: RoleKey) {
  if (role === 'owner') return false;
  return role !== 'finance' || viewer.isOwner;
}

/** Nobody changes their own roles except to drop them; the Owner role is never dropped, only transferred. */
export function canRevoke(viewer: Viewer, grant: Grant, isSelf: boolean) {
  if (grant.role === 'owner') return false;
  return isSelf || canGrant(viewer, grant.role);
}

export const SWITCHER = {
  variants: [{ key: 'A', name: 'Acesso na pessoa' }],
  states: [
    { key: 'owner', name: 'Vendo como dono' },
    { key: 'admin', name: 'Vendo como admin' },
  ],
  extras: [
    {
      param: 'transfer',
      options: [
        { key: 'direct', name: 'Posse: na hora' },
        { key: 'accept', name: 'Posse: com aceite' },
      ],
    },
  ],
};
