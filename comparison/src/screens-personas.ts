import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Persona } from '@/inventory';

/**
 * The screens lane's personas: the eight of `inventory/personas.yaml`, each
 * with the Church it renders in (its Active Church, selected over the API
 * after sign-in, so a person with two Churches never lands on the picker).
 */

const PERSONAS_FILE = path.join(
  import.meta.dir,
  '..',
  'inventory',
  'personas.yaml',
);

const ACTIVE_CHURCH: Record<string, string | null> = {
  'signed-out': null,
  'no-church': null,
  'church-owner': 'igreja-semente',
  'church-admin': 'igreja-colheita',
  'ministry-admin': 'igreja-semente',
  leader: 'igreja-semente',
  member: 'igreja-semente',
  volunteer: 'igreja-semente',
};

export type ScreensPersona =
  | { key: string; kind: 'signed-out' }
  | { key: string; kind: 'signed-in'; email: string; church: string | null }
  /** Named in personas.yaml but with no seed user yet: not run, listed as pending. */
  | { key: string; kind: 'pending'; reason: string };

export function screensPersonas(): ScreensPersona[] {
  const { personas } = Bun.YAML.parse(readFileSync(PERSONAS_FILE, 'utf8')) as {
    personas: Persona[];
  };
  return personas.map((persona): ScreensPersona => {
    if (persona.key === 'signed-out') {
      return { key: persona.key, kind: 'signed-out' };
    }
    if (!persona.seedUser) {
      return {
        key: persona.key,
        kind: 'pending',
        reason: `${persona.name}: the development seed has no user for it yet`,
      };
    }
    return {
      key: persona.key,
      kind: 'signed-in',
      email: persona.seedUser,
      church: ACTIVE_CHURCH[persona.key] ?? null,
    };
  });
}

/** `SEED_PERSONA_PASSWORD` as the side's own seed defines it. */
export function seedPassword(worktree: string): string {
  const source = readFileSync(
    path.join(worktree, 'apps/server/seeds/blueprints/credentials.ts'),
    'utf8',
  );
  const password = /SEED_PERSONA_PASSWORD = '([^']+)'/.exec(source)?.[1];
  if (!password) throw new Error(`${worktree}: no SEED_PERSONA_PASSWORD`);
  return password;
}
