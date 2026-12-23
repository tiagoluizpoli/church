/**
 * Four Churches in the billing states a 30-day Trial hides (spec #1550,
 * section 11), and three with this month's Bill unpaid, paid and with no
 * payer (spec #1551), and four that are late: overdue, waiting for the Lock,
 * locked, and with nothing to lock (spec #1552), one under a Courtesy and one
 * with a waived Bill (spec #1554). Each has its own Owner. Every
 * identity is fictional and every identifier fixed, so a reload replaces the
 * same graph.
 */
const church = (n: number, slug: string, name: string, owner: string) => {
  const nn = String(n).padStart(2, '0');
  return {
    church: {
      id: `b111ca00-0000-4000-8000-0000000000${nn}`,
      name,
      slug,
      timezone: 'America/Sao_Paulo',
      adminInvitationId: `b111ca00-0000-4000-8000-0000000004${nn}`,
    },
    owner: {
      userId: `b111ca00-0000-4000-8000-0000000010${nn}`,
      name: owner,
      email: `${owner.toLowerCase().replace(' ', '.')}@${slug}.test`,
      churchMembershipId: `b111ca00-0000-4000-8000-0000000040${nn}`,
    },
  };
};

export const BILLING_STATES_BLUEPRINT = {
  trialEndingSoon: church(
    1,
    'igreja-teste-acabando',
    'Igreja Teste Acabando',
    'Lucia Prado',
  ),
  costingMoney: church(2, 'igreja-ja-paga', 'Igreja Já Paga', 'Marcos Lima'),
  turningOffAtMonthEnd: church(
    3,
    'igreja-desligando',
    'Igreja Desligando',
    'Sofia Reis',
  ),
  nearNextRange: church(
    4,
    'igreja-quase-na-faixa',
    'Igreja Quase na Faixa',
    'Tomas Alves',
  ),
  billUnpaid: church(
    5,
    'igreja-fatura-aberta',
    'Igreja Fatura Aberta',
    'Rita Souza',
  ),
  billPaid: church(
    6,
    'igreja-fatura-paga',
    'Igreja Fatura Paga',
    'Paulo Nunes',
  ),
  billNoPayer: church(
    7,
    'igreja-sem-pagador',
    'Igreja Sem Pagador',
    'Clara Dias',
  ),
  graceOverdue: church(
    8,
    'igreja-fatura-atrasada',
    'Igreja Fatura Atrasada',
    'Helena Castro',
  ),
  graceWaiting: church(
    9,
    'igreja-aguardando-bloqueio',
    'Igreja Aguardando Bloqueio',
    'Bruno Teixeira',
  ),
  graceLocked: church(10, 'igreja-bloqueada', 'Igreja Bloqueada', 'Ines Moura'),
  graceNothingToLock: church(
    11,
    'igreja-nada-a-bloquear',
    'Igreja Nada a Bloquear',
    'Davi Rocha',
  ),
  courtesy: church(
    12,
    'igreja-em-cortesia',
    'Igreja em Cortesia',
    'Marta Vieira',
  ),
  billWaived: church(
    13,
    'igreja-fatura-dispensada',
    'Igreja Fatura Dispensada',
    'Otavio Melo',
  ),
} as const;

/** This month's Bill of each Church that has one, by a fixed id. */
export const BILLING_STATES_BILLS = {
  billUnpaid: { id: 'b111ca00-0000-4000-8000-000000008005', status: 'unpaid' },
  billPaid: { id: 'b111ca00-0000-4000-8000-000000008006', status: 'paid' },
  billNoPayer: { id: 'b111ca00-0000-4000-8000-000000008007', status: 'unpaid' },
} as const;

/** Last month's Bill of the waived Church, forgiven by the Platform Operator. */
export const BILLING_STATES_WAIVED_BILL = {
  id: 'b111ca00-0000-4000-8000-000000008013',
} as const;

/** Past its ending notice, which goes out 30 days before the last day. */
export const BILLING_STATES_COURTESY_DAYS_LEFT = 29;

/**
 * Each late Church's one unpaid Bill. `dueDaysAgo` places it in the Grace
 * Period, so the dates stay true whenever the seed loads.
 */
export const BILLING_STATES_LATE_BILLS = {
  graceOverdue: {
    id: 'b111ca00-0000-4000-8000-000000008008',
    dueDaysAgo: 8,
    hasPayer: true,
  },
  graceWaiting: {
    id: 'b111ca00-0000-4000-8000-000000008009',
    dueDaysAgo: 16,
    hasPayer: true,
  },
  graceLocked: {
    id: 'b111ca00-0000-4000-8000-000000008010',
    dueDaysAgo: 20,
    hasPayer: true,
  },
  graceNothingToLock: {
    id: 'b111ca00-0000-4000-8000-000000008011',
    dueDaysAgo: 8,
    hasPayer: false,
  },
} as const;
