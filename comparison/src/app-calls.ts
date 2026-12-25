import type { ApiInit, StepContext } from '@/journey';

/**
 * Setup the two sides do differently (#1941). Where the baseline and the branch
 * name a route differently, the server's answer chooses, never the side's name:
 * in a proof run both sides are the baseline.
 */

type Call = [path: string, init: ApiInit];

async function newRouteOrOld(
  context: Pick<StepContext, 'api'>,
  current: Call,
  old: Call,
) {
  let call = current;
  let response = await context.api(...call);
  if (response.status() === 404) {
    call = old;
    response = await context.api(...call);
  }
  if (!response.ok()) {
    const [path, { method }] = call;
    const text = await response.text();
    throw new Error(`${method} ${path}: ${response.status()} ${text}`);
  }
}

/**
 * The screen names #1547 changed, old or new (#1729): each side shows only its
 * own, so one pattern does for both.
 */
export const OPEN_CYCLE = {
  button: /^(Enviar aos ministérios|Abrir ciclo)$/,
  buttonTestId: /^(send|open)-cycle-button$/,
  summaryTestId: /^cycle-(send|open)-summary$/,
  confirmTestId: /^confirm-cycle-(send|open)-button$/,
  dialog: /^(Enviar .* aos ministérios|Abrir .* para os ministérios)\?$/,
  confirm: /^(Enviar|Abrir)/,
  toast: /Ciclo (enviado aos|aberto para os) ministérios/,
  badge: /^(Enviado|Aberto)$/,
  noSchedules:
    /Nenhum (Ciclo enviado|ciclo aberto) (aos|para os) seus [Mm]inistérios ainda\./,
};

/**
 * SQL that says whether membership `mm` of volunteer `v` leads its Ministry.
 * The branch keeps leaders as grants and dropped the column.
 */
export async function leadsMinistry({ query }: Pick<StepContext, 'query'>) {
  const [column] = await query(
    `select 1 from information_schema.columns
     where table_name = 'ministry_membership' and column_name = 'ministry_access_level'`,
  );
  return column
    ? `(mm.ministry_access_level = 'leader')`
    : `exists (select 1 from access_grant g where g.user_id = v.user_id
         and g.ministry_id = mm.ministry_id and g.role = 'ministry-leader')`;
}

/** The Acesso tab's names, old or new: each side shows only its own. */
export const ACCESS = {
  section: /^(Acesso à Igreja|Perfis de acesso)$/,
  giveAdmin: /^(Tornar Administrador|Dar perfil)$/,
  takeAdmin:
    /^(Remover Administrador|Tirar Administrador de .+|Largar Administrador)$/,
  takeConfirm: /^(Remover Administrador|Tirar perfil|Largar)$/,
  dropDialog:
    /^(Remover seu próprio acesso de Administrador|Largar Administrador)\?$/,
  given: (name: string) =>
    new RegExp(`^${name} agora (é|tem o perfil) Administrador\\.`),
  taken: (name: string) =>
    new RegExp(`^${name} não (é mais|tem mais o perfil) Administrador\\.`),
  dropped:
    /^Você não (é mais Administrador desta Igreja|tem mais o perfil Administrador)\./,
};

export function postOpenCycle(
  context: Pick<StepContext, 'api'>,
  cycleId: string,
) {
  const cycle = `/api/v1/admin/cycles/${cycleId}`;
  return newRouteOrOld(
    context,
    [`${cycle}/open`, { method: 'POST' }],
    [`${cycle}/send`, { method: 'POST' }],
  );
}

export function makeChurchAdmin(context: StepContext, memberId: string) {
  const person = `/api/v1/people/${memberId}`;
  return newRouteOrOld(
    context,
    [
      `${person}/access-roles`,
      { method: 'POST', data: { role: 'admin', ministryId: null } },
    ],
    [
      `${person}/church-access`,
      { method: 'PATCH', data: { accessLevel: 'admin' } },
    ],
  );
}

/**
 * Renames a User in the journey's database copy: the one write through
 * `query`, since no route on the branch writes a User name (#1941).
 */
export async function setUserName(
  { query }: StepContext,
  { email, name }: { email: string; name: string },
) {
  const rows = await query(
    'update "user" set name = $1 where email = $2 returning id',
    [name, email],
  );
  if (rows.length !== 1) {
    throw new Error(`renaming ${email} changed ${rows.length} rows, not 1`);
  }
}
