import {
  addMilliseconds,
  fromHttpDate,
  type Instant,
  millisecondsBetween,
  now,
} from '@lunalabs/time';
import type { RecordServerDateInput } from './server-clock.types';

/** How far the server's clock is ahead of this device's, in ms; 0 while unknown or within the header's precision. */
let offsetMs = 0;

/** The HTTP `Date` header has whole seconds: a smaller gap is its rounding, not a wrong clock. */
const TRUSTED_GAP_MS = 2000;

/** Learns the server's clock from a response's `Date` header, received at `receivedAt` on this device. */
export function recordServerDate({
  header,
  receivedAt,
}: RecordServerDateInput) {
  const server = fromHttpDate({ value: header });
  const gap = server
    ? millisecondsBetween({ start: receivedAt, end: server })
    : 0;
  offsetMs = Math.abs(gap) < TRUSTED_GAP_MS ? 0 : gap;
}

/** Now on the server's clock, so a server deadline is not cut short (or stretched) by a wrong device clock. */
export function serverNow(): Instant {
  return addMilliseconds({ instant: now(), milliseconds: offsetMs });
}
