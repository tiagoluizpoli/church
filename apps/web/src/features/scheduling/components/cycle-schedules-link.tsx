import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { buttonVariants } from '@/components/ui/button';
import { useFormControlSize } from '@/components/ui/form-control-size';
import type { CycleActionProps } from '@/shared/components/cycle-actions.types';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { useModuleOff } from '@/shared/hooks/use-module-off';

/** The longest search Escalas takes; a Cycle's name may be longer. */
const SEARCH_MAX_LENGTH = 100;

/** From a Cycle to the Ministries' Schedules in it: Escalas, searched by its name. */
export function CycleSchedulesLink({ name, state }: CycleActionProps) {
  const size = useFormControlSize();
  const schedulingOff = useModuleOff({ module: 'scheduling' });
  const { access } = useCallerCapabilities();
  // A draft has not reached the Ministries, so it has no Schedules yet.
  if (
    state === 'draft' ||
    schedulingOff ||
    !access.heldAnywhere({ permission: 'scheduling:schedules.view' })
  ) {
    return null;
  }
  return (
    <Link
      to="/app/schedules"
      search={{ search: name.slice(0, SEARCH_MAX_LENGTH), period: 'all' }}
      className={buttonVariants({
        variant: 'outline',
        size,
        className: 'mr-auto',
      })}
    >
      {m.cycle_review_ministry_schedules()}
    </Link>
  );
}
