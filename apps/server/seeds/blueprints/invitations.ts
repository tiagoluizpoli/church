/** Who sent an invitation: the ChurchAdmin, or the Ministry's first leader. */
export type InvitationSender = 'church-admin' | 'ministry-leader';

/** Where an offer ended; open offers read as expired once their expiry passes. */
export type InvitationOutcome =
  | { state: 'open' }
  /** Revoked by hand by the ChurchAdmin, `daysAfterSent` days after it went out. */
  | { state: 'revoked'; daysAfterSent: number }
  /** Declined by the new person on the public page, before signing in. */
  | { state: 'declined'; daysAfterSent: number };

/**
 * A Ministry Invitation to a new address, paired with a Church Invitation
 * of its own (ADR-0019): only someone outside the Church is invited.
 */
export interface MinistryInvitationBlueprint {
  email: string;
  ministry: string;
  level: 'volunteer' | 'leader';
  roles: readonly string[];
  sentBy: InvitationSender;
  /** Days from the anchor, sent at noon in the Church Timezone. */
  sentOn: number;
  outcome: InvitationOutcome;
}

/** A standalone admin Church Invitation, sent by the ChurchAdmin. */
export interface AdminInvitationBlueprint {
  email: string;
  /** Days from the anchor, sent at noon in the Church Timezone. */
  sentOn: number;
}

export interface InvitationsBlueprint {
  ministry: readonly MinistryInvitationBlueprint[];
  admin: readonly AdminInvitationBlueprint[];
}

/**
 * Igreja Semente's invitations still on the way in, or closed without anyone
 * joining: what Pessoas → Convites lists. Every address is new to the app, so
 * none belongs to a User. With the 7-day lifetime, on the anchor day two are
 * pending (expiring tomorrow and in five days), one expired three days ago,
 * one was revoked and one declined, plus a pending admin invitation.
 */
export const IGREJA_SEMENTE_INVITATIONS: InvitationsBlueprint = {
  ministry: [
    {
      email: 'bruna.campos@convidados.test',
      ministry: 'Kids',
      level: 'volunteer',
      roles: ['Auxiliar'],
      sentBy: 'ministry-leader',
      sentOn: -6,
      outcome: { state: 'open' },
    },
    {
      email: 'diego.nunes@convidados.test',
      ministry: 'Projeção',
      level: 'leader',
      roles: ['Operador de Projeção'],
      sentBy: 'church-admin',
      sentOn: -2,
      outcome: { state: 'open' },
    },
    {
      email: 'fabio.lima@convidados.test',
      ministry: 'Estacionamento',
      level: 'volunteer',
      roles: ['Orientador de Estacionamento'],
      sentBy: 'ministry-leader',
      sentOn: -10,
      outcome: { state: 'open' },
    },
    {
      email: 'larissa.prado@convidados.test',
      ministry: 'Intercessão',
      level: 'volunteer',
      roles: ['Intercessor'],
      sentBy: 'church-admin',
      sentOn: -5,
      outcome: { state: 'revoked', daysAfterSent: 4 },
    },
    {
      email: 'otavio.reis@convidados.test',
      ministry: 'Kids',
      level: 'volunteer',
      roles: ['Auxiliar'],
      sentBy: 'ministry-leader',
      sentOn: -8,
      outcome: { state: 'declined', daysAfterSent: 4 },
    },
  ],
  admin: [{ email: 'renata.alves@convidados.test', sentOn: -1 }],
};
