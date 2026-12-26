import type { IsModuleOffInput } from '@/shared/utils/module-state.types';

/**
 * The one place that tells a Module that is off from a permission the caller
 * doesn't hold. Only the Church's own answer says "off": while it loads, or
 * after a failed read, the Module isn't off and each page stays as it is.
 */
export function isModuleOff({ module, modulesOn }: IsModuleOffInput): boolean {
  return modulesOn !== undefined && !modulesOn.includes(module);
}
