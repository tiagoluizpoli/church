import { describe, expect, it } from 'bun:test';
import {
  parseScreenshotArgs,
  readSeedPassword,
  resolvePersonaEmail,
} from '../../screenshot/persona-screenshot-args';

const SEEDS = [
  "{ name: 'André Carvalho', email: 'andre.carvalho@igreja-semente.test' }",
  "email: 'natalia.viana@igreja-semente.test', website: 'contato@igreja-semente.test'",
  "email: 'ana.lima@igreja-colheita.test' } { email: 'ana.souza@igreja-semente.test' }",
];

describe('parseScreenshotArgs', () => {
  it('defaults everything but the persona', () => {
    expect(parseScreenshotArgs({ argv: ['--persona', 'andre'] })).toEqual({
      persona: 'andre',
      path: '/app',
      theme: 'light',
      width: 1440,
      height: 1900,
      fullPage: false,
      out: undefined,
      click: undefined,
      church: undefined,
      baseUrl: undefined,
    });
  });

  it('reads every flag', () => {
    const args = parseScreenshotArgs({
      argv: [
        '--persona=helena',
        '--path=/app/people',
        '--theme=dark',
        '--width=390',
        '--height=844',
        '--full-page',
        '--out=/tmp/x',
        '--click=Perfil',
        '--church=Igreja Colheita',
        '--base-url=http://localhost:3101',
      ],
    });
    expect(args).toMatchObject({
      theme: 'dark',
      width: 390,
      fullPage: true,
      click: 'Perfil',
      church: 'Igreja Colheita',
      baseUrl: 'http://localhost:3101',
    });
  });

  it.each([
    [[]],
    [['--persona', 'a', '--theme', 'blue']],
    [['--persona', 'a', '--width', '0']],
    [['--persona', 'a', '--height', 'tall']],
    [['--persona', 'a', '--unknown']],
  ])('refuses %j', (argv) => {
    expect(() => parseScreenshotArgs({ argv })).toThrow();
  });
});

describe('resolvePersonaEmail', () => {
  it('finds a short name by its first email label', () => {
    expect(resolvePersonaEmail({ persona: 'Andre', seedSources: SEEDS })).toBe(
      'andre.carvalho@igreja-semente.test',
    );
  });

  it('passes a full email through', () => {
    expect(
      resolvePersonaEmail({
        persona: 'x.y@igreja-semente.test',
        seedSources: [],
      }),
    ).toBe('x.y@igreja-semente.test');
  });

  it('refuses an unknown or ambiguous name', () => {
    expect(() =>
      resolvePersonaEmail({ persona: 'zeca', seedSources: SEEDS }),
    ).toThrow(/No seeded/);
    expect(() =>
      resolvePersonaEmail({ persona: 'ana', seedSources: SEEDS }),
    ).toThrow(/several/);
  });
});

describe('readSeedPassword', () => {
  it('reads the constant', () => {
    expect(
      readSeedPassword({
        source: "export const SEED_PERSONA_PASSWORD = 'pw-1';",
      }),
    ).toBe('pw-1');
  });

  it('fails without it', () => {
    expect(() => readSeedPassword({ source: '' })).toThrow();
  });
});
