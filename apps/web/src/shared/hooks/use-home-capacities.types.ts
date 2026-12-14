export interface HomeCapacities {
  /** Church section: ChurchAdmin. */
  church: boolean;
  /** Ministries I lead: ChurchAdmin (every Ministry) or a Ministry leader. */
  leadership: boolean;
  /** My serving: serving membership only. */
  serving: boolean;
  /** Identity of the leadership authority (admin flag + led Ministries); changes when it grows or shrinks. */
  leadershipScope: string;
}

export type HomeCapacityState =
  | { status: 'resolving' }
  | { status: 'error'; retry: () => void }
  | { status: 'ready'; capacities: HomeCapacities };
