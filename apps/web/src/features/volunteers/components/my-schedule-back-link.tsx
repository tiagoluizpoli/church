import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import { cn } from '@/lib/utils';

interface MyScheduleBackLinkProps {
  /** Return to this Assignment instead of the My schedule list. */
  assignmentId?: string;
}

const className =
  'radius-control -ml-2 inline-flex min-h-11 items-center gap-1 self-start px-2 font-medium text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring';

/**
 * Below md the shell shows no breadcrumb, so the page carries its own way back.
 * The breadcrumb can't name the Assignment a Volunteer came from, so that way
 * back shows at every width.
 */
export function MyScheduleBackLink({ assignmentId }: MyScheduleBackLinkProps) {
  const icon = <ChevronLeft aria-hidden="true" className="size-5" />;
  if (assignmentId) {
    return (
      <Link
        to="/app/my-schedule/$assignmentId"
        params={{ assignmentId }}
        className={className}
      >
        {icon}
        {m.my_schedule_ministry_back_to_shift()}
      </Link>
    );
  }
  return (
    <Link to="/app/my-schedule" className={cn(className, 'md:hidden')}>
      {icon}
      {m.nav_my_schedule()}
    </Link>
  );
}
