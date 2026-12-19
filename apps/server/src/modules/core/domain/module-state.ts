import type { IsModuleOnInput } from './module-state.types';

/** Modules that are always on: they have no record. */
const ALWAYS_ON_MODULES: ReadonlySet<string> = new Set(['core', 'billing']);

/** Is a Module on in the Church that `modulesOn` was read for? No record means off. */
export function isModuleOn({ module, modulesOn }: IsModuleOnInput): boolean {
  return ALWAYS_ON_MODULES.has(module) || modulesOn.includes(module);
}
