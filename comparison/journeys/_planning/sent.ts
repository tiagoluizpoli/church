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
  currentId: string;
  oracao: CreatedEvent;
}

/**
 * The shared Sent Cycles (see `sentWithEvents`), optionally changed further
 * over the API, then one opened: "Ciclo enviado" (`future`, the default) or
 * "Ciclo atual" (`current`, with the running Event). `fixture.get(side)`
 * gives their ids.
 */
export function sentCycle(
  then?: (context: StepContext, fixture: SentFixture) => Promise<void>,
  { open = 'future' }: { open?: 'future' | 'current' } = {},
) {
  const fixture = perSide<SentFixture>();
  const steps = [
    setup('create the Sent Cycles', fixture, async (context) => {
      const created = await sentWithEvents(context);
      await then?.(context, created);
      return created;
    }),
    openCycle(
      open === 'future' ? 'open Ciclo enviado' : 'open Ciclo atual',
      (side: Side) =>
        open === 'future'
          ? fixture.get(side).cycleId
          : fixture.get(side).currentId,
    ),
  ];
  return { fixture, steps };
}
