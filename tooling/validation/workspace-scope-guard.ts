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
  });

  if (failures.length > 0) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  }
}
