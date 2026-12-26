import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Workspace {
  path: string;
  name: string | undefined;
}

export function getWorkspaceScopeFailures({
  workspaces,
}: {
  workspaces: Workspace[];
}): string[] {
  return workspaces.flatMap(({ path, name }) => {
    // Reusable packages in libs/ are scoped @lunalabs/; Church code is @church/.
    const scope = path.startsWith('libs/') ? '@lunalabs/' : '@church/';
    if (!name?.startsWith(scope)) {
      return [`${path}: workspace name '${name}' must start with '${scope}'`];
    }
    return [];
  });
}

export interface LibFile {
  path: string;
  content: string;
}

/** ADR-0028: a libs/ package is copyable unchanged, so its scripts, configs
 * and env schema never reach into the repository around it. */
export function getLibOutsideReferenceFailures({
  files,
}: {
  files: LibFile[];
}): string[] {
  return files
    .filter(({ content }) => content.includes('../../'))
    .map(
      ({ path }) =>
        `${path}: references '../../'; a libs/ package must stand alone (ADR-0028)`,
    );
}

/** The files at the root of each libs/ package (package.json, configs, .env.schema). */
function readLibFiles(): LibFile[] {
  if (!existsSync('libs')) return [];
  return readdirSync('libs', { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) =>
      readdirSync(join('libs', entry.name), { withFileTypes: true })
        .filter((file) => file.isFile())
        .map((file) => {
          const path = join('libs', entry.name, file.name);
          return { path, content: readFileSync(path, 'utf-8') };
        }),
    );
}

function readWorkspaces(): Workspace[] {
  const workspaces: Workspace[] = [];
  for (const dir of ['apps', 'packages', 'libs']) {
    if (!existsSync(dir)) continue;
    const entries = readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const pkgPath = join(dir, entry.name, 'package.json');
      if (entry.isDirectory() && existsSync(pkgPath)) {
        const { name } = JSON.parse(readFileSync(pkgPath, 'utf-8'));
        workspaces.push({ path: pkgPath, name });
      }
    }
  }
  return workspaces;
}

if (import.meta.main) {
  const failures = getWorkspaceScopeFailures({
    workspaces: readWorkspaces(),
  }).concat(getLibOutsideReferenceFailures({ files: readLibFiles() }));

  if (failures.length > 0) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  }
}
