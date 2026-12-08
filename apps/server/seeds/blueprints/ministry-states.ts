import { ESTACIONAMENTO } from './directory/estacionamento';
import { INTERCESSAO } from './directory/intercessao';
import { KIDS } from './directory/kids';
import {
  defineMinistry,
  type MinistryBlueprint,
  type Person,
} from './directory/types';

/** A Ministry leader who holds no Role: leads the Ministry, never scheduled. */
export interface RoleLessLeaderBlueprint {
  person: Person;
  ministry: MinistryBlueprint;
}

/** A Volunteer whose Ministry leader ended one of their Ministry Memberships. */
export interface MinistryRemovalBlueprint {
  email: string;
  ministry: MinistryBlueprint;
  /** The Roles the ended membership held; they stay as its record. */
  roleNames: readonly string[];
  /** The remover's optional note, as written. */
  message: string;
  /** When it ended, in days before the anchor, at noon. */
  daysBeforeAnchor: number;
}

/** A Ministry leader the ChurchAdmin made one. */
export interface MinistryLevelChangeBlueprint {
  email: string;
  ministry: MinistryBlueprint;
  daysBeforeAnchor: number;
}

/**
 * The Ministry Membership states the Membros tab and the member inbox show
 * that the schedules don't: loaded after the sent Cycle, so its trail of
 * availability and publish notices never includes them.
 */
export interface MinistryStatesBlueprint {
  /** A Ministry with a Role and nobody in it yet: the Membros empty state. */
  emptyMinistry: MinistryBlueprint;
  roleLessLeader: RoleLessLeaderBlueprint;
  removal: MinistryRemovalBlueprint;
  levelChange: MinistryLevelChangeBlueprint;
}

export const IGREJA_SEMENTE_MINISTRY_STATES: MinistryStatesBlueprint = {
  emptyMinistry: defineMinistry({
    name: 'Recepção',
    roles: ['Recepcionista'],
    sectors: [],
    schedule: [],
  }),
  roleLessLeader: {
    person: {
      name: 'Sérgio Lacerda',
      email: 'sergio.lacerda@igreja-semente.test',
    },
    ministry: INTERCESSAO,
  },
  removal: {
    email: 'rafael.moura@igreja-semente.test',
    ministry: ESTACIONAMENTO,
    roleNames: ['Orientador de Estacionamento'],
    message:
      'Obrigado por servir no estacionamento! Agora o Kids precisa mais de você.',
    daysBeforeAnchor: 4,
  },
  levelChange: {
    email: 'natalia.viana@igreja-semente.test',
    ministry: KIDS,
    daysBeforeAnchor: 3,
  },
};
