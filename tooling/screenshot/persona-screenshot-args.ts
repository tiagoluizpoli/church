import { parseArgs } from 'node:util';

/** The flags of `bun run screenshot` (docs/agents/frontend.md). */
export interface ScreenshotArgs {
  /** A seeded email, or a short name such as `andre`. */
  persona: string;
  path: string;
  theme: 'light' | 'dark';
  width: number;
  height: number;
  fullPage: boolean;
  out?: string;
  /** Accessible-name regex of a button to press before a second shot. */
  click?: string;
  /** Text of the church card to open on the picker; the first when unset. */
  church?: string;
  baseUrl?: string;
}

export const SCREENSHOT_USAGE =
  'Usage: bun run screenshot -- --persona <email|name> [--path /app] [--theme light|dark] [--width 1440] [--height 1900] [--full-page] [--out <dir>] [--click <name regex>] [--church <name>] [--base-url <url>]';

const SEED_EMAIL = /[a-z0-9.]+@igreja-[a-z]+\.test/g;
const SEED_PASSWORD = /SEED_PERSONA_PASSWORD\s*=\s*'([^']+)'/;

interface ArgvInput {
  argv: string[];
}

export function parseScreenshotArgs(input: ArgvInput): ScreenshotArgs {
  const { values } = parseArgs({
    args: input.argv,
    strict: true,
    options: {
      persona: { type: 'string' },
      path: { type: 'string', default: '/app' },
      theme: { type: 'string', default: 'light' },
      width: { type: 'string', default: '1440' },
      height: { type: 'string', default: '1900' },
      'full-page': { type: 'boolean', default: false },
      out: { type: 'string' },
      click: { type: 'string' },
      church: { type: 'string' },
      'base-url': { type: 'string' },
    },
  });
  const width = Number(values.width);
  const height = Number(values.height);
  if (!values.persona)
    throw new Error(`--persona is required.\n${SCREENSHOT_USAGE}`);
  if (values.theme !== 'light' && values.theme !== 'dark') {
    throw new Error(`--theme must be light or dark, not '${values.theme}'.`);
  }
  if (
    !Number.isInteger(width) ||
    width <= 0 ||
    !Number.isInteger(height) ||
    height <= 0
  ) {
    throw new Error('--width and --height must be positive integers.');
  }
  return {
    persona: values.persona,
    path: values.path,
    theme: values.theme,
    width,
    height,
    fullPage: values['full-page'],
    out: values.out,
    click: values.click,
    church: values.church,
    baseUrl: values['base-url'],
  };
}

interface ResolvePersonaInput {
  persona: string;
  /** Text of the seed blueprints, searched for seeded emails. */
  seedSources: string[];
}

/** A full email passes through; `andre` finds `andre.carvalho@…` when unique. */
export function resolvePersonaEmail(input: ResolvePersonaInput): string {
  const persona = input.persona.toLowerCase();
  if (persona.includes('@')) return persona;

  const emails = new Set(
    input.seedSources.flatMap((source) => source.match(SEED_EMAIL) ?? []),
  );
  const matches = [...emails].filter((email) => {
    const local = email.split('@')[0] ?? '';
    return local === persona || local.startsWith(`${persona}.`);
  });
  if (matches.length === 1) return matches[0] as string;
  throw new Error(
    matches.length === 0
      ? `No seeded persona matches '${input.persona}'.`
      : `'${input.persona}' matches several personas: ${matches.join(', ')}.`,
  );
}

interface CredentialsSourceInput {
  source: string;
}

/** `SEED_PERSONA_PASSWORD`, read as text: tooling may not import apps/server. */
export function readSeedPassword(input: CredentialsSourceInput): string {
  const password = input.source.match(SEED_PASSWORD)?.[1];
  if (!password)
    throw new Error('SEED_PERSONA_PASSWORD not found in the seed credentials.');
  return password;
}
