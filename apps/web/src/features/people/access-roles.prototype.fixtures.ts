// PROTOTYPE (#1497 Granting Access Roles): throwaway, lives only on prototype/1497-access-roles.
import type {
  AccessRoleDef,
  Grant,
  Ministry,
  Person,
  RoleKey,
  Viewer,
} from '@/features/people/access-roles.prototype.types';

export const CHURCH_NAME = 'Igreja Esperança';

export const MINISTRIES: Ministry[] = [
  { id: 'louvor', name: 'Louvor' },
  { id: 'recepcao', name: 'Recepção' },
  { id: 'kids', name: 'Kids' },
];

/** Launch catalog from "Owner, church roles and platform capabilities" (#1304). Kids names are placeholders. */
export const ROLES: AccessRoleDef[] = [
  {
    key: 'owner',
    name: 'Dono',
    module: 'Núcleo',
    scope: 'church',
    allows:
      'Tudo o que a igreja usa, inclusive financeiro. Só uma pessoa por igreja; passa adiante, não se dá.',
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
    allows:
      'Faturas, forma de pagamento e dados de cobrança. Só o dono pode dar.',
  },
  {
    key: 'leader',
    name: 'Líder',
    module: 'Núcleo',
    scope: 'ministry',
    allows:
      'Cuida de um ministério: membros, funções e, com Escalas ligado, as escalas.',
  },
  {
    key: 'checkin',
    name: 'Operador de check-in',
    module: 'Kids',
    scope: 'ministry',
    allows: 'Faz entrada e saída das crianças no culto.',
    onlyIn: ['kids'],
  },
];

export const AUTO_ROLES = [
  {
    key: 'member',
    name: 'Membro',
    why: 'Faz parte da igreja',
  },
  {
    key: 'volunteer',
    name: 'Voluntário',
    why: 'Faz parte do ministério',
  },
] as const;

export const PEOPLE: Person[] = [
  {
    id: 'tiago',
    name: 'Tiago Moreira',
    email: 'tiago@exemplo.com',
    ministries: ['louvor'],
  },
  {
    id: 'ana',
    name: 'Ana Souza',
    email: 'ana@exemplo.com',
    ministries: ['recepcao'],
  },
  {
    id: 'bruno',
    name: 'Bruno Lima',
    email: 'bruno@exemplo.com',
    ministries: ['louvor'],
  },
  {
    id: 'carla',
    name: 'Carla Ribeiro',
    email: 'carla@exemplo.com',
    ministries: ['kids', 'recepcao'],
  },
  {
    id: 'daniel',
    name: 'Daniel Costa',
    email: 'daniel@exemplo.com',
    ministries: ['louvor', 'kids'],
  },
  {
    id: 'elisa',
    name: 'Elisa Martins',
    email: 'elisa@exemplo.com',
    ministries: [],
  },
  {
    id: 'felipe',
    name: 'Felipe Araújo',
    email: 'felipe@exemplo.com',
    ministries: ['recepcao'],
  },
  {
    id: 'gabriela',
    name: 'Gabriela Nunes',
    email: 'gabriela@exemplo.com',
    ministries: ['kids'],
  },
];

export const INITIAL_GRANTS: Grant[] = [
  { id: 'g1', personId: 'ana', role: 'admin' },
  { id: 'g2', personId: 'ana', role: 'finance' },
  { id: 'g3', personId: 'felipe', role: 'admin' },
  { id: 'g4', personId: 'elisa', role: 'finance' },
  { id: 'g5', personId: 'bruno', role: 'leader', ministryId: 'louvor' },
  { id: 'g6', personId: 'carla', role: 'leader', ministryId: 'kids' },
  { id: 'g7', personId: 'carla', role: 'checkin', ministryId: 'kids' },
  { id: 'g8', personId: 'gabriela', role: 'checkin', ministryId: 'kids' },
  { id: 'g9', personId: 'felipe', role: 'leader', ministryId: 'recepcao' },
];

export const VIEWERS: Record<string, Viewer> = {
  owner: { personId: 'tiago', isOwner: true },
  admin: { personId: 'ana', isOwner: false },
};

export const roleOf = (key: RoleKey) =>
  ROLES.find((role) => role.key === key) as AccessRoleDef;
export const personOf = (id: string) =>
  PEOPLE.find((person) => person.id === id) as Person;
export const ministryOf = (id: string) =>
  MINISTRIES.find((ministry) => ministry.id === id) as Ministry;

/** Who-grants-what from #1304: Owner grants anything; Admin anything but Finance; ownership is only transferred. */
export function canGrant(viewer: Viewer, role: RoleKey) {
  if (role === 'owner') return false;
  if (role === 'finance') return viewer.isOwner;
  return true;
}

/** Nobody changes their own roles except to drop them; Finance stays the Owner's to take away. */
export function canRevoke(viewer: Viewer, grant: Grant) {
  if (grant.personId === viewer.personId) return true;
  return canGrant(viewer, grant.role);
}

export const scopeLabel = (grant: Pick<Grant, 'ministryId'>) =>
  grant.ministryId ? ministryOf(grant.ministryId).name : 'Igreja toda';
