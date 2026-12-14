import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { Glob } from 'bun';
import ts from 'typescript';

/**
 * What a file imports, resolved to repository paths without a bundler (#1644):
 * relative paths, each project's tsconfig `paths` aliases and the `@church/*`
 * workspace packages' `exports`. A named import is followed through
 * re-exports to the file that declares it, so a barrel never hides a crossing.
 */
export interface ResolvedImport {
  /** The file that declares what is imported, or the imported module itself. */
  path: string;
  /** The imported name, for a named import through `@church/db`. */
  table?: string;
  /** The specifier as written in the import. */
  specifier: string;
}

const RESOLVED_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mts', '.cts'];
const INDEX_FILES = RESOLVED_EXTENSIONS.map(
  (extension) => `/index${extension}`,
);
const JS_EXTENSION = /\.[cm]?jsx?$/;
const PACKAGE_MANIFESTS = '{apps,packages,libs}/*/package.json';
const DATABASE_PACKAGE = '@church/db';
// A package's `exports` value: a path, or conditions holding one.
type ExportTarget = string | { types?: string; default?: string } | null;

interface Workspace {
  name: string;
  dir: string;
  exports: Record<string, ExportTarget> | null;
  main: string | null;
}

interface AliasPattern {
  prefix: string;
  suffix: string;
  targets: string[];
}

interface ModuleExports {
  /** Names the module declares itself. */
  local: Set<string>;
  /** Exported name → [module specifier, name there]. */
  named: Map<string, [string, string]>;
  /** `export * from` specifiers. */
  stars: string[];
}

interface DeclaringFileInput {
  path: string;
  name: string;
  /** Files already searched, so a re-export cycle ends. */
  visited: Set<string>;
}

interface ResolveSpecifierInput {
  importer: string;
  specifier: string;
}

export interface ImportResolverInput {
  root: string;
}

export class ImportResolver {
  private readonly root: string;
  private readonly workspaces: Workspace[];
  private readonly aliases = new Map<string, AliasPattern[]>();
  private readonly sourceFiles = new Map<string, ts.SourceFile | null>();
  private readonly moduleExports = new Map<string, ModuleExports>();

  constructor({ root }: ImportResolverInput) {
    this.root = root;
    this.workspaces = [
      ...new Glob(PACKAGE_MANIFESTS).scanSync({ cwd: root }),
    ].map((manifest) => {
      const { name, exports, main } = JSON.parse(
        readFileSync(join(root, manifest), 'utf8'),
      ) as Partial<Workspace>;
      return {
        name: name ?? '',
        dir: dirname(manifest),
        exports: exports ?? null,
        main: main ?? null,
      };
    });
  }

  /**
   * Every module `path` imports or re-exports, resolved inside the repository;
   * an external module keeps its specifier as its path.
   */
  importsOf(path: string): ResolvedImport[] {
    const sourceFile = this.parse(path);
    if (!sourceFile) return [];
    const resolved: ResolvedImport[] = [];
    const add = (specifier: string, names: string[] | null) => {
      const target = this.resolveSpecifier({ importer: path, specifier });
      if (target === null) {
        resolved.push({ path: specifier, specifier });
        return;
      }
      if (names === null) {
        resolved.push({ path: target, specifier });
        return;
      }
      const isDatabase =
        specifier === DATABASE_PACKAGE ||
        specifier.startsWith(`${DATABASE_PACKAGE}/`);
      for (const name of names) {
        const declaring =
          this.declaringFile({ path: target, name, visited: new Set() }) ??
          target;
        resolved.push(
          isDatabase
            ? { path: declaring, table: name, specifier }
            : { path: declaring, specifier },
        );
      }
    };
    const visit = (node: ts.Node) => {
      if (
        ts.isImportDeclaration(node) &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        add(node.moduleSpecifier.text, importedNames(node.importClause));
      } else if (
        ts.isExportDeclaration(node) &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        add(node.moduleSpecifier.text, reExportedNames(node));
      } else if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments[0] &&
        ts.isStringLiteralLike(node.arguments[0])
      ) {
        add(node.arguments[0].text, null);
      } else if (
        ts.isImportTypeNode(node) &&
        ts.isLiteralTypeNode(node.argument) &&
        ts.isStringLiteral(node.argument.literal)
      ) {
        const { qualifier } = node;
        const names =
          qualifier && ts.isIdentifier(qualifier) ? [qualifier.text] : null;
        add(node.argument.literal.text, names);
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    return resolved;
  }

  private parse(path: string): ts.SourceFile | null {
    if (!this.sourceFiles.has(path)) {
      const file = join(this.root, path);
      this.sourceFiles.set(
        path,
        existsSync(file)
          ? ts.createSourceFile(
              path,
              readFileSync(file, 'utf8'),
              ts.ScriptTarget.ESNext,
              true,
            )
          : null,
      );
    }
    return this.sourceFiles.get(path) ?? null;
  }

  // The file that declares `name`, following re-exports; null when unknown.
  private declaringFile({
    path,
    name,
    visited,
  }: DeclaringFileInput): string | null {
    if (visited.has(path)) return null;
    visited.add(path);
    const { local, named, stars } = this.exportsOf(path);
    if (local.has(name)) return path;
    const reExport = named.get(name);
    if (reExport) {
      const [specifier, original] = reExport;
      const target = this.resolveSpecifier({ importer: path, specifier });
      return target
        ? this.declaringFile({ path: target, name: original, visited })
        : path;
    }
    for (const specifier of stars) {
      const target = this.resolveSpecifier({ importer: path, specifier });
      const found =
        target && this.declaringFile({ path: target, name, visited });
      if (found) return found;
    }
    return null;
  }

  private exportsOf(path: string): ModuleExports {
    const cached = this.moduleExports.get(path);
    if (cached) return cached;
    const exports: ModuleExports = {
      local: new Set(),
      named: new Map(),
      stars: [],
    };
    for (const statement of this.parse(path)?.statements ?? []) {
      collectExports(statement, exports);
    }
    this.moduleExports.set(path, exports);
    return exports;
  }

  // The repository path `specifier` names from `importer`; null when external.
  private resolveSpecifier({
    importer,
    specifier,
  }: ResolveSpecifierInput): string | null {
    if (specifier.startsWith('.')) {
      return this.resolveFile(normalize(join(dirname(importer), specifier)));
    }
    for (const { prefix, suffix, targets } of this.aliasesFor(importer)) {
      if (
        specifier.startsWith(prefix) &&
        specifier.endsWith(suffix) &&
        specifier.length >= prefix.length + suffix.length
      ) {
        const star = specifier.slice(
          prefix.length,
          specifier.length - suffix.length,
        );
        const [target] = targets;
        return target ? this.resolveFile(target.replace('*', star)) : null;
      }
    }
    return this.resolveWorkspace(specifier);
  }

  private resolveWorkspace(specifier: string): string | null {
    const workspace = this.workspaces.find(
      ({ name }) => specifier === name || specifier.startsWith(`${name}/`),
    );
    if (!workspace) return null;
    const { name, dir, exports, main } = workspace;
    const subpath = `.${specifier.slice(name.length)}`;
    if (exports === null) {
      const entry = subpath === '.' ? (main ?? 'index') : subpath;
      return this.resolveFile(join(dir, entry));
    }
    for (const [pattern, value] of Object.entries(exports)) {
      const path =
        typeof value === 'string' ? value : (value?.types ?? value?.default);
      if (!path) continue;
      const [prefix = '', suffix = ''] = pattern.split('*');
      const matches = pattern.includes('*')
        ? subpath.startsWith(prefix) && subpath.endsWith(suffix)
        : subpath === pattern;
      if (!matches) continue;
      const star = subpath.slice(prefix.length, subpath.length - suffix.length);
      return this.resolveFile(join(dir, path.replace('*', star)));
    }
    return null;
  }

  // Each project's own tsconfig `paths`, longest prefix first, as tsc picks.
  private aliasesFor(importer: string): AliasPattern[] {
    const project = this.workspaces
      .map(({ dir }) => dir)
      .find((dir) => importer.startsWith(`${dir}/`));
    if (!project) return [];
    const cached = this.aliases.get(project);
    if (cached) return cached;
    const configPath = join(this.root, project, 'tsconfig.json');
    const { config } = existsSync(configPath)
      ? ts.readConfigFile(configPath, ts.sys.readFile)
      : { config: undefined };
    const options = (config?.compilerOptions ?? {}) as {
      baseUrl?: string;
      paths?: Record<string, string[]>;
    };
    const base = join(project, options.baseUrl ?? '.');
    const patterns = Object.entries(options.paths ?? {})
      .map(([pattern, targets]) => {
        const [prefix = '', suffix = ''] = pattern.split('*');
        return {
          prefix,
          suffix,
          targets: targets.map((target) => join(base, target)),
        };
      })
      .sort((a, b) => b.prefix.length - a.prefix.length);
    this.aliases.set(project, patterns);
    return patterns;
  }

  // A module path with its extension or index file, relative to the root.
  private resolveFile(base: string): string | null {
    const path = normalize(base);
    if (path.startsWith('..')) return null;
    const stem = path.replace(JS_EXTENSION, '');
    const candidates = [
      path,
      ...RESOLVED_EXTENSIONS.map((extension) => `${stem}${extension}`),
      ...INDEX_FILES.map((index) => `${path}${index}`),
    ];
    return (
      candidates.find(
        (candidate) =>
          RESOLVED_EXTENSIONS.some((extension) =>
            candidate.endsWith(extension),
          ) && existsSync(join(this.root, candidate)),
      ) ?? path
    );
  }
}

// The names an import declaration binds by name; null for a namespace,
// default-only or side-effect import, which takes the module as a whole.
function importedNames(clause: ts.ImportClause | undefined): string[] | null {
  const bindings = clause?.namedBindings;
  if (!clause || !bindings || ts.isNamespaceImport(bindings)) return null;
  const names = bindings.elements.map(
    ({ propertyName, name }) => (propertyName ?? name).text,
  );
  return clause.name ? [...names, 'default'] : names;
}

function reExportedNames(node: ts.ExportDeclaration): string[] | null {
  const { exportClause } = node;
  if (!exportClause || ts.isNamespaceExport(exportClause)) return null;
  return exportClause.elements.map(
    ({ propertyName, name }) => (propertyName ?? name).text,
  );
}

function modifierKinds(node: ts.Node): Set<ts.SyntaxKind> {
  const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) : [];
  return new Set((modifiers ?? []).map(({ kind }) => kind));
}

// A declaration that exports its own name: function, class, interface, type,
// enum or namespace.
function declaredName(statement: ts.Statement): string | undefined {
  const isNamed =
    ts.isFunctionDeclaration(statement) ||
    ts.isClassDeclaration(statement) ||
    ts.isInterfaceDeclaration(statement) ||
    ts.isTypeAliasDeclaration(statement) ||
    ts.isEnumDeclaration(statement) ||
    ts.isModuleDeclaration(statement);
  const name = isNamed ? statement.name : undefined;
  return name && ts.isIdentifier(name) ? name.text : undefined;
}

function collectExports(statement: ts.Statement, exports: ModuleExports) {
  const { local, named, stars } = exports;
  if (ts.isExportDeclaration(statement)) {
    const specifier =
      statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)
        ? statement.moduleSpecifier.text
        : null;
    const clause = statement.exportClause;
    if (!clause) {
      if (specifier) stars.push(specifier);
    } else if (ts.isNamespaceExport(clause)) {
      local.add(clause.name.text);
    } else {
      for (const { propertyName, name } of clause.elements) {
        if (specifier) {
          named.set(name.text, [specifier, (propertyName ?? name).text]);
        } else {
          local.add(name.text);
        }
      }
    }
    return;
  }
  if (ts.isExportAssignment(statement)) {
    local.add('default');
    return;
  }
  const modifiers = modifierKinds(statement);
  if (!modifiers.has(ts.SyntaxKind.ExportKeyword)) return;
  if (ts.isVariableStatement(statement)) {
    for (const { name } of statement.declarationList.declarations) {
      if (ts.isIdentifier(name)) local.add(name.text);
    }
    return;
  }
  if (modifiers.has(ts.SyntaxKind.DefaultKeyword)) local.add('default');
  const name = declaredName(statement);
  if (name) local.add(name);
}
