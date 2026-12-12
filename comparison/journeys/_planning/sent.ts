import {
  type CreatedEvent,
  openCycle,
  perSide,
  sentWithEvents,
  setup,
} from './helpers';
import type { Side } from '@/baseline';
import type { StepContext } from '@/journey';

export interface SentFixture {
  cycleId: string;
  conferencia: CreatedEvent;
  casais: CreatedEvent;
  oracao: CreatedEvent;
}

/**
 * The shared Sent "Ciclo atual" (see `sentWithEvents`), optionally changed
 * further over the API, then opened. `fixture.get(side)` gives its ids.
 */
export function sentCycle(
  then?: (context: StepContext, fixture: SentFixture) => Promise<void>,
) {
  const fixture = perSide<SentFixture>();
  const steps = [
    setup('create a Sent Cycle', fixture, async (context) => {
      const created = await sentWithEvents(context);
      await then?.(context, created);
      return created;
    }),
    openCycle('open the Sent Cycle', (side: Side) => fixture.get(side).cycleId),
  ];
  return { fixture, steps };
}
