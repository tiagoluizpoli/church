export interface RosterSeatsProps {
  /** Who holds a place, server-ordered. */
  people: { name: string; isYou: boolean }[];
  /** Places nobody holds yet. */
  openCount: number;
}
