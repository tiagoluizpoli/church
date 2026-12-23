/**
 * Four Churches in the billing states a 30-day Trial hides (spec #1550,
 * section 11), and three with this month's Bill unpaid, paid and with no
 * payer (spec #1551), each with its own Owner. Every identity is fictional and every
 * identifier fixed, so a reload replaces the same graph.
 */
const church = (n: number, slug: string, name: string, owner: string) => ({
  church: {
    id: `b111ca00-0000-4000-8000-00000000000${n}`,
    name,
    slug,
    timezone: 'America/Sao_Paulo',
    adminInvitationId: `b111ca00-0000-4000-8000-00000000040${n}`,
  },
  owner: {
    userId: `b111ca00-0000-4000-8000-00000000100${n}`,
    name: owner,
    email: `${owner.toLowerCase().replace(' ', '.')}@${slug}.test`,
    churchMembershipId: `b111ca00-0000-4000-8000-00000000400${n}`,
  },
});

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
} as const;

/** This month's Bill of each Church that has one, by a fixed id. */
export const BILLING_STATES_BILLS = {
  billUnpaid: { id: 'b111ca00-0000-4000-8000-000000008005', status: 'unpaid' },
  billPaid: { id: 'b111ca00-0000-4000-8000-000000008006', status: 'paid' },
  billNoPayer: { id: 'b111ca00-0000-4000-8000-000000008007', status: 'unpaid' },
} as const;
