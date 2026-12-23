// A git hook (lefthook pre-push → validate:affected → bun test tooling)
// exports GIT_DIR and friends; tests that run git in temp dirs would
// otherwise write to the repository the hook runs in. GitHub Actions exports
// CI and GITHUB_* (GITHUB_BASE_REF moves a guard's base), so a test that does
// not set them would pass locally and fail in CI (#1278).
for (const key of Object.keys(process.env)) {
  if (key === 'CI' || /^(GIT|GITHUB)_/.test(key)) delete process.env[key];
}

// Fixtures create their own repositories and identities. Keep global/system
// config, including signing and hooks, out of those child Git processes.
process.env.GIT_CONFIG_GLOBAL = '/dev/null';
process.env.GIT_CONFIG_NOSYSTEM = '1';

// varlock and turbo send telemetry over the network; no test waits on it.
process.env.DO_NOT_TRACK = '1';

const withEnv = (options: unknown) => {
  const object = typeof options === 'object' && options !== null ? options : {};
  // After the spread, so an explicit `env: undefined` still gets process.env.
  return {
    ...object,
    env: ('env' in object ? object.env : undefined) ?? process.env,
  };
};

// Bun.spawn/spawnSync default to the env captured at startup, not the
// current process.env, so the deletion above alone does not reach them.
for (const name of ['spawn', 'spawnSync'] as const) {
  const original = Bun[name];
  // Bun's own property is non-configurable; keep it writable for spyOn.
  Object.defineProperty(Bun, name, {
    value: (...args: unknown[]) =>
      Array.isArray(args[0])
        ? Reflect.apply(original, Bun, [args[0], withEnv(args[1])])
        : Reflect.apply(original, Bun, [withEnv(args[0])]),
    writable: true,
  });
}
