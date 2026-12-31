/** One filled seat; a null name is a Person who deleted their account (spec #1545). */
export interface RosterSeat {
  name: string | null;
  isYou: boolean;
}

export interface RosterSeatsProps {
  /** Who holds a place, server-ordered; a deleted account's is still filled. */
  people: RosterSeat[];
  /** Places nobody holds yet. */
  openCount: number;
}
