import type { CalendarDay } from '@lunalabs/time';
import type { GatheringsBlueprint } from './gatherings';
import { losingBlockIds } from '@/modules/core/domain/services/planning/template-precedence-application';
import type {
  PrecedencePair,
  PrecedenceTemplate,
} from '@/modules/core/domain/services/planning/template-precedence-application.types';

export interface LosingGatheringBlocksInput {
  gatherings: GatheringsBlueprint;
  templateName: string;
  day: CalendarDay;
}

interface PrecedenceTemplateInput {
  gatherings: GatheringsBlueprint;
  name: string;
}

function precedenceTemplate({
  gatherings,
  name,
}: PrecedenceTemplateInput): PrecedenceTemplate {
  const template = gatherings.templates.find(
    (candidate) => candidate.name === name,
  );
  if (!template) throw new Error(`EventTemplate ${name} is not a gathering.`);
  return {
    id: template.name,
    name: template.name,
    recurrence: template.recurrence,
    blocks: template.blocks.map((block) => ({
      id: block.key,
      startTime: block.startTime,
      endTime: block.endTime,
    })),
  };
}

/**
 * The template's block keys that lose to a winner on `day`, by the app's own
 * rule: the cycle's generation never makes them, so neither does the seed.
 */
export function losingGatheringBlocks({
  gatherings,
  templateName,
  day,
}: LosingGatheringBlocksInput): Set<string> {
  const pairs: PrecedencePair[] = gatherings.precedences.map(
    ({ winner, loser }) => ({
      winner: precedenceTemplate({ gatherings, name: winner }),
      loser: precedenceTemplate({ gatherings, name: loser }),
    }),
  );
  return losingBlockIds({
    day,
    loser: precedenceTemplate({ gatherings, name: templateName }),
    pairs,
  });
}
