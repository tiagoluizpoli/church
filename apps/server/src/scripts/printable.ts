/** A Church types its name: no control character of it reaches the operator's terminal. */
export function printable(name: string): string {
  return name.replace(/\p{Cc}/gu, ' ');
}
