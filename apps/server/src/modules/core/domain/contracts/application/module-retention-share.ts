/**
 * A switchable Module's answer to the retention extension point (spec #1555,
 * decision 12): with one registered, its data is counted for deletion while
 * it is off. Its tables carry their `retention` marks beside their person-data
 * marks; its share of the deletion itself comes with ticket 3.
 */
export interface ModuleRetentionShare {
  /** The Module's prefix (`scheduling`). */
  readonly module: string;
}
