import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import ts from 'typescript';
import { resolveBase } from './base-commit';
import { readApplicationSourceFiles, type SourceFile } from './source-files';
import {
  followRenames,
  readSpecifierRenames,
  withoutSpecifierRenames,
} from './specifier-renames';
import { readBaseBaseline, readTouched } from './web-types-guard';

const REPO_ROOT = resolve(import.meta.dir, '../..');
export const BASELINE_PATH =
  'tooling/validation/english-identifiers-baseline.json';
const ALLOWLIST_PATH = 'tooling/validation/english-identifiers-allowlist.json';
export const EN_CATALOGUE_PATH = 'packages/i18n/messages/en.json';
const PT_CATALOGUE_PATH = 'packages/i18n/messages/pt-BR.json';

const CHECKED_ROOT_PATTERN =
  /^(?:apps\/(?:web|server)|(?:packages|libs)\/[^/]+)\/src\//;
const CODE_PATH_PATTERN = /\.tsx?$/;
const CSS_PATH_PATTERN = /\.css$/;
// Generated code: the API client, the route tree, the Paraglide catalogue.
const EXEMPT_PATH_PATTERN =
  /^apps\/web\/src\/infrastructure\/api\/|routeTree\.gen\.ts$|^packages\/i18n\/src\/paraglide/;
const MIN_WORD_LENGTH = 4;

/** Path → the Portuguese names it held when the guard turned on. */
export type EnglishIdentifiersBaseline = Record<string, string[]>;
/** Word → why it is not Portuguese in code. */
export type EnglishIdentifiersAllowlist = Record<string, string>;
type Catalogue = Record<string, string>;

export interface Finding {
  path: string;
  /** The file name, declared identifier, `.class`, `#id` or message key. */
  name: string;
  word: string;
}

interface TextInput {
  text: string;
}

export interface VocabularyInput {
  ptBR: Catalogue;
  en: Catalogue;
  allowlist: EnglishIdentifiersAllowlist;
}

export interface FindPortugueseInput {
  files: SourceFile[];
  en: Catalogue;
  vocabulary: Set<string>;
}

export interface CheckEnglishIdentifiersInput {
  findings: Finding[];
  baseline: EnglishIdentifiersBaseline;
  /** The baseline at the merge base; null when it did not exist there. */
  baseBaseline: EnglishIdentifiersBaseline | null;
  /** Paths the branch changed, committed or not. */
  touched: Set<string>;
}

function catalogueWords({ text }: TextInput): string[] {
  return (
    text
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .match(/\p{L}+/gu) ?? []
  ).filter((word) => word.length >= MIN_WORD_LENGTH);
}

/** Words of the pt-BR values that no en value uses, minus the allowlist. */
export function buildVocabulary({
  ptBR,
  en,
  allowlist,
}: VocabularyInput): Set<string> {
  const english = new Set(
    Object.values(en).flatMap((text) => catalogueWords({ text })),
  );
  return new Set(
    Object.values(ptBR)
      .flatMap((text) => catalogueWords({ text }))
      .filter((word) => !english.has(word) && !(word in allowlist)),
  );
}

/** `AgoraSpotlightProps`, `agora-dash`, `home_agora_title` → lowercase words. */
export function splitIdentifier({ text }: TextInput): string[] {
  return (text.match(/[A-Z]+(?![a-z])|[A-Z]?[a-z]+/g) ?? []).map((word) =>
    word.toLowerCase(),
  );
}

function bindingNames({ name }: { name: ts.BindingName }): string[] {
  if (ts.isIdentifier(name)) return [name.text];
  return name.elements.flatMap((element) =>
    ts.isOmittedExpression(element) ? [] : bindingNames({ name: element.name }),
  );
}

/** Declared names and literal element ids; other strings and comments are data. */
function codeNames({ path, source }: SourceFile): string[] {
  const names: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      (ts.isFunctionDeclaration(node) ||
        ts.isClassDeclaration(node) ||
        ts.isInterfaceDeclaration(node) ||
        ts.isTypeAliasDeclaration(node) ||
        ts.isEnumDeclaration(node)) &&
      node.name
    ) {
      names.push(node.name.text);
    } else if (ts.isVariableDeclaration(node)) {
      names.push(...bindingNames({ name: node.name }));
    } else if (
      ts.isJsxAttribute(node) &&
      node.name.getText() === 'id' &&
      node.initializer &&
      ts.isStringLiteral(node.initializer)
    ) {
      names.push(`#${node.initializer.text}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(path, source, ts.ScriptTarget.ESNext, true));
  return names;
}

function cssClassNames({ source }: SourceFile): string[] {
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/"[^"]*"|'[^']*'/g, '');
  return [...code.matchAll(/\.(-?[A-Za-z_][\w-]*)/g)].map(
    (match) => `.${match[1]}`,
  );
}

function fileNames({ path, source }: SourceFile): string[] {
  const name = basename(path);
  if (CODE_PATH_PATTERN.test(path)) {
    return [name, ...codeNames({ path, source })];
  }
  return [name, ...cssClassNames({ path, source })];
}

/** Every file name, declared name, class selector, id and en key with a Portuguese word. */
export function findPortuguese({
  files,
  en,
  vocabulary,
}: FindPortugueseInput): Finding[] {
  const findings: Finding[] = [];
  const add = ({ path, names }: { path: string; names: string[] }) => {
    for (const name of new Set(names)) {
      const word = splitIdentifier({ text: name }).find((part) =>
        vocabulary.has(part),
      );
      if (word) findings.push({ path, name, word });
    }
  };
  for (const file of files) {
    if (
      CHECKED_ROOT_PATTERN.test(file.path) &&
      (CODE_PATH_PATTERN.test(file.path) || CSS_PATH_PATTERN.test(file.path)) &&
      !EXEMPT_PATH_PATTERN.test(file.path)
    ) {
      add({ path: file.path, names: fileNames(file) });
    }
  }
  add({
    path: EN_CATALOGUE_PATH,
    names: Object.keys(en).filter((key) => key !== '$schema'),
  });
  return findings;
}

/**
 * Only translation values may be Portuguese, as a ratchet (ADR-0017): names
 * listed in the baseline pass until a branch touches their file, then they
 * must be renamed. The baseline only shrinks.
 */
export function checkEnglishIdentifiers({
  findings,
  baseline,
  baseBaseline,
  touched,
}: CheckEnglishIdentifiersInput): string[] {
  const failures: string[] = [];
  const found = new Set(findings.map(({ path, name }) => `${path}\0${name}`));
  const sorted = findings.toSorted(
    (a, b) => a.path.localeCompare(b.path) || a.name.localeCompare(b.name),
  );
  for (const { path, name, word } of sorted) {
    const prefix = `${path}: ${name} has the Portuguese word "${word}"`;
    if (!baseline[path]?.includes(name)) {
      failures.push(`${prefix}; rename in English`);
    } else if (touched.has(path) && path !== EN_CATALOGUE_PATH) {
      // The catalogue changes on most branches; its keys ratchet one by one.
      failures.push(
        `${prefix}, in a baselined file this branch touches; rename in English and drop it from ${BASELINE_PATH}`,
      );
    }
  }
  for (const [path, names] of Object.entries(baseline).toSorted(([a], [b]) =>
    a.localeCompare(b),
  )) {
    for (const name of names) {
      if (!found.has(`${path}\0${name}`)) {
        failures.push(
          `${BASELINE_PATH}: ${path} ${name} is renamed or gone; remove its entry`,
        );
      } else if (baseBaseline && !baseBaseline[path]?.includes(name)) {
        failures.push(
          `${BASELINE_PATH}: ${path} ${name} was added; the baseline only shrinks`,
        );
      }
    }
  }
  return failures;
}

function readJson<T>({ path }: { path: string }): T {
  return JSON.parse(readFileSync(resolve(REPO_ROOT, path), 'utf8')) as T;
}

/** The current findings as a baseline, to turn the guard on. */
export function toBaseline({
  findings,
}: {
  findings: Finding[];
}): EnglishIdentifiersBaseline {
  const baseline: EnglishIdentifiersBaseline = {};
  for (const { path, name } of findings.toSorted(
    (a, b) => a.path.localeCompare(b.path) || a.name.localeCompare(b.name),
  )) {
    baseline[path] = [...(baseline[path] ?? []), name];
  }
  return baseline;
}

if (import.meta.main) {
  let baseRef: string;
  try {
    // The shared base order (#1273); a missing base fails closed (#1233).
    baseRef = resolveBase({ cwd: REPO_ROOT });
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
  const en = readJson<Catalogue>({ path: EN_CATALOGUE_PATH });
  const cssFiles = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '*.css'],
    { cwd: REPO_ROOT, encoding: 'utf8' },
  )
    .split('\n')
    .filter((path) => path && existsSync(resolve(REPO_ROOT, path)))
    .map((path) => ({
      path,
      source: readFileSync(resolve(REPO_ROOT, path), 'utf8'),
    }));
  const findings = findPortuguese({
    files: [...readApplicationSourceFiles(), ...cssFiles],
    en,
    vocabulary: buildVocabulary({
      ptBR: readJson<Catalogue>({ path: PT_CATALOGUE_PATH }),
      en,
      allowlist: readJson<EnglishIdentifiersAllowlist>({
        path: ALLOWLIST_PATH,
      }),
    }),
  });
  if (process.argv.includes('--print-baseline')) {
    console.log(JSON.stringify(toBaseline({ findings }), null, 2));
    process.exit(0);
  }
  const baselineFile = resolve(REPO_ROOT, BASELINE_PATH);
  const touched = readTouched({ baseRef });
  // ADR-0017's Modules exception: a specifier-only rename is not a touch.
  const renames = readSpecifierRenames({ baseRef });
  const baseBaseline = readBaseBaseline<EnglishIdentifiersBaseline>({
    baseRef,
    path: BASELINE_PATH,
  });
  const failures = checkEnglishIdentifiers({
    findings,
    baseline: existsSync(baselineFile)
      ? readJson<EnglishIdentifiersBaseline>({ path: BASELINE_PATH })
      : {},
    baseBaseline:
      baseBaseline && followRenames({ baseline: baseBaseline, renames }),
    touched: withoutSpecifierRenames({ touched, renames }),
  });
  if (failures.length > 0) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  }
}
