/** The Modules on in one Church, by name, as read for one request or one change. */
export type ModulesOn = readonly string[];

export interface IsModuleOnInput {
  module: string;
  modulesOn: ModulesOn;
}
