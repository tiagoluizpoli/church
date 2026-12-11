import { describe, expect, it } from 'bun:test';
import { SEED_PERSONA_USERS, seedPersonaIds } from '@/seed-personas';

// Literals from the development recipe's own deriveSeedId (apps/server/seeds).
describe('seed persona ids', () => {
  it('matches the ids the development recipe gives the second Semente admin', () => {
    const admin = SEED_PERSONA_USERS.find(
      (persona) => persona.email === 'silvia.tavares@igreja-semente.test',
    );
    expect(admin && seedPersonaIds(admin)).toEqual({
      userId: '0398e35e-a3d9-86f0-902a-b5e8231b6da2',
      churchId: 'e84a3f41-09e2-88e6-9b7e-c37970495925',
      membershipId: '5abb470d-5c1a-81cf-b48e-80f60a9394d8',
    });
  });

  it('gives the User with no Church a user id and no Church Membership', () => {
    const churchless = SEED_PERSONA_USERS.find(
      (persona) => persona.email === 'lucia.fontes@exemplo.test',
    );
    expect(churchless && seedPersonaIds(churchless)).toEqual({
      userId: '8b7db825-e16d-8920-a51e-ea6fe68ff527',
      churchId: null,
      membershipId: null,
    });
  });
});
