import { organization, user } from '@church/db';
import type { ObjectStorage } from '@lunalabs/file-storage';
import { type CalendarDay, now, today } from '@lunalabs/time';
import { hashPassword } from 'better-auth/crypto';
import { eq, like } from 'drizzle-orm';
import { SEED_PERSONA_PASSWORD } from '../blueprints/credentials';
import {
  PILOT_CHURCH,
  PILOT_CHURCH_EMAIL_DOMAIN,
  PILOT_CHURCH_GATHERINGS,
  type PilotChurchPeople,
  pilotChurchWithPeople,
} from '../blueprints/pilot-church';
import type { SeededChurchSummary, SeedRecipe } from '../recipe';
import { loadChurchDirectory } from './development';
import { loadGatherings } from './development-gatherings';

export interface PilotChurchRecipeResult {
  church: SeededChurchSummary;
  adminEmail: string;
}

export interface CreatePilotChurchRecipeInput {
  /** The seed's base date; omitted, today in the Church's time zone. */
  anchor?: CalendarDay;
  /** Where the logo is uploaded; without it the Church has no logo. */
  objectStorage?: ObjectStorage;
  /** Omitted, the Church has only its ChurchAdmin. */
  people?: PilotChurchPeople;
}

/** Loads the pilot Church beside whatever is there; a reload replaces it. */
export function createPilotChurchRecipe({
  anchor = today({
    instant: now(),
    timeZone: PILOT_CHURCH.church.timezone,
  }),
  objectStorage,
  people = {},
}: CreatePilotChurchRecipeInput): SeedRecipe<PilotChurchRecipeResult> {
  return {
    name: 'pilot-church',
    load: async ({ db }) => {
      await db
        .delete(organization)
        .where(eq(organization.slug, PILOT_CHURCH.church.slug));
      await db
        .delete(user)
        .where(like(user.email, `%@${PILOT_CHURCH_EMAIL_DOMAIN}`));

      const { church, ministries } = await loadChurchDirectory({
        db,
        blueprint: pilotChurchWithPeople({ people }),
        passwordHash: await hashPassword(SEED_PERSONA_PASSWORD),
        userIdByEmail: new Map(),
        objectStorage,
        anchor,
      });
      await loadGatherings({
        db,
        churchId: church.id,
        blueprint: PILOT_CHURCH_GATHERINGS,
        ministries,
        addresses: PILOT_CHURCH.church.addresses ?? [],
      });
      return { church, adminEmail: PILOT_CHURCH.churchAdmin.email };
    },
  };
}
