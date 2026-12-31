/** Every Home cache section; a widget's reads and its registry `cacheSection` must name the same one. */
export type HomeSection = 'church' | 'leadership' | 'serving';

export interface HomeSectionQueryKeyInput {
  section: HomeSection;
  churchId: string;
  userId: string;
  /** Further discriminators, e.g. a filter. */
  parts?: readonly unknown[];
}

export interface HomeSectionQueryPrefixInput {
  section: HomeSection;
}
