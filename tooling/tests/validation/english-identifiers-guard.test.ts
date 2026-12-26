import { describe, expect, it } from 'bun:test';
import {
  BASELINE_PATH,
  buildVocabulary,
  checkEnglishIdentifiers,
  EN_CATALOGUE_PATH,
  findPortuguese,
  splitIdentifier,
} from '../../validation/english-identifiers-guard';

const FILE = 'apps/web/src/features/core/home/components/priority-line.tsx';

const vocabulary = buildVocabulary({
  ptBR: { now: 'Agora', base: 'Base da escala', date: 'Data' },
  en: { now: 'Now', base: 'Schedule base', date: 'Date' },
  allowlist: { data: 'English: data' },
});

const find = ({ path = FILE, source }: { path?: string; source: string }) =>
  findPortuguese({ files: [{ path, source }], en: {}, vocabulary }).map(
    ({ name, word }) => `${name}:${word}`,
  );

describe('buildVocabulary', () => {
  it('keeps pt-BR words no en value uses, minus the allowlist', () => {
    expect([...vocabulary].toSorted()).toEqual(['agora', 'escala']);
  });
});

describe('splitIdentifier', () => {
  it('splits camel, Pascal, kebab and snake case into lowercase words', () => {
    expect(splitIdentifier({ text: 'AgoraSpotlightProps' })).toEqual([
      'agora',
      'spotlight',
      'props',
    ]);
    expect(splitIdentifier({ text: '.agora-dash' })).toEqual(['agora', 'dash']);
    expect(splitIdentifier({ text: 'home_agora_title' })).toEqual([
      'home',
      'agora',
      'title',
    ]);
    expect(splitIdentifier({ text: 'HTMLAgora' })).toEqual(['html', 'agora']);
  });
});

describe('findPortuguese', () => {
  it('checks a reusable package under libs/', () => {
    expect(
      find({ path: 'libs/time/src/clock.ts', source: 'const agora = 1;' }),
    ).toEqual(['agora:agora']);
  });

  it('fails Portuguese declared names, element ids and file names', () => {
    expect(
      find({
        path: 'apps/web/src/features/core/home/components/agora-line.tsx',
        source: [
          'export const AgoraLine = () => <p id="agora-title" />;',
          'interface AgoraProps {}',
          'type EscalaRow = string;',
          'function useAgora() {}',
          'const { agoraItems } = props;',
        ].join('\n'),
      }),
    ).toEqual([
      'agora-line.tsx:agora',
      'AgoraLine:agora',
      '#agora-title:agora',
      'AgoraProps:agora',
      'EscalaRow:escala',
      'useAgora:agora',
      'agoraItems:agora',
    ]);
  });

  it('passes the same word in string literals and comments', () => {
    expect(
      find({
        source: [
          '// agora: the Home priority',
          "const label = 'agora';",
          'const PriorityLine = () => <p className="agora">{"Agora"}</p>;',
        ].join('\n'),
      }),
    ).toEqual([]);
  });

  it('passes an allowlisted word', () => {
    expect(find({ source: 'const dataRows = 1;' })).toEqual([]);
  });

  it('checks CSS class selectors, but not comments or strings', () => {
    expect(
      find({
        path: 'apps/web/src/features/core/home/components/home-dash.css',
        source:
          '/* .agora-old */\n.agora-dash { content: ".escala"; }\n.priority-dash {}',
      }),
    ).toEqual(['.agora-dash:agora']);
  });

  it('checks en message keys and skips generated code', () => {
    expect(
      findPortuguese({
        files: [
          {
            path: 'apps/web/src/infrastructure/api/agora.ts',
            source: 'const agora = 1;',
          },
          { path: 'apps/web/src/routeTree.gen.ts', source: 'const agora = 1;' },
          { path: 'apps/web/tests/agora.test.ts', source: 'const agora = 1;' },
        ],
        en: Object.fromEntries([
          ['$schema', 'x'],
          ['home_agora_title', 'Now'],
          ['home_priority', 'Now'],
        ]),
        vocabulary,
      }),
    ).toEqual([
      { path: EN_CATALOGUE_PATH, name: 'home_agora_title', word: 'agora' },
    ]);
  });
});

describe('checkEnglishIdentifiers', () => {
  const finding = { path: FILE, name: 'AgoraLine', word: 'agora' };
  const check = ({
    baseline = {},
    baseBaseline = baseline,
    touched = [],
    findings = [finding],
  }: {
    baseline?: Record<string, string[]>;
    baseBaseline?: Record<string, string[]> | null;
    touched?: string[];
    findings?: (typeof finding)[];
  }) =>
    checkEnglishIdentifiers({
      findings,
      baseline,
      baseBaseline,
      touched: new Set(touched),
    });

  it('fails a Portuguese name outside the baseline', () => {
    expect(check({})).toEqual([
      `${FILE}: AgoraLine has the Portuguese word "agora"; rename in English`,
    ]);
  });

  it('passes a baselined name while its file is untouched', () => {
    expect(check({ baseline: { [FILE]: ['AgoraLine'] } })).toEqual([]);
  });

  it('fails a baselined name once the branch touches its file', () => {
    expect(
      check({ baseline: { [FILE]: ['AgoraLine'] }, touched: [FILE] }),
    ).toEqual([
      `${FILE}: AgoraLine has the Portuguese word "agora", in a baselined file this branch touches; rename in English and drop it from ${BASELINE_PATH}`,
    ]);
  });

  it('lets the catalogue change without renaming its baselined keys', () => {
    const key = { path: EN_CATALOGUE_PATH, name: 'x_agora', word: 'agora' };
    expect(
      check({
        findings: [key],
        baseline: { [EN_CATALOGUE_PATH]: ['x_agora'] },
        touched: [EN_CATALOGUE_PATH],
      }),
    ).toEqual([]);
  });

  it('fails an entry that is renamed or gone, so the baseline shrinks', () => {
    expect(
      check({ findings: [], baseline: { [FILE]: ['AgoraLine'] } }),
    ).toEqual([
      `${BASELINE_PATH}: ${FILE} AgoraLine is renamed or gone; remove its entry`,
    ]);
  });

  it('fails an entry added since the merge base', () => {
    expect(
      check({ baseline: { [FILE]: ['AgoraLine'] }, baseBaseline: {} }),
    ).toEqual([
      `${BASELINE_PATH}: ${FILE} AgoraLine was added; the baseline only shrinks`,
    ]);
  });

  it('accepts the whole baseline when it is new at the merge base', () => {
    expect(
      check({ baseline: { [FILE]: ['AgoraLine'] }, baseBaseline: null }),
    ).toEqual([]);
  });
});
