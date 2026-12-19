import { createFileRoute, Outlet } from '@tanstack/react-router';
import { ModuleGate } from '@/shared/components/module-gate';

export const Route = createFileRoute('/app/_active-church/schedules')({
  component: SchedulingPrepareLayout,
});

function SchedulingPrepareLayout() {
  return (
    <ModuleGate module="scheduling">
      <Outlet />
    </ModuleGate>
  );
}
