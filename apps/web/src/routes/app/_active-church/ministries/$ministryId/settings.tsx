import { m } from '@church/i18n/messages';
import { createFileRoute, Outlet } from '@tanstack/react-router';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { useMinistrySettingsEntries } from '@/routes/app/_active-church/ministries/-ministry-sections';
import { MinistrySettingsSurface } from '@/shared/components/ministry-settings-surface';

export const Route = createFileRoute(
  '/app/_active-church/ministries/$ministryId/settings',
)({
  component: MinistrySettingsLayout,
});

/** The list and the surface of Configurações; each entry is a page inside it. */
function MinistrySettingsLayout() {
  const { ministryId } = Route.useParams();
  const { general, modules } = useMinistrySettingsEntries({ ministryId });
  if (modules.some(({ isPending }) => isPending)) {
    return (
      <Pending label={m.ministry_loading()}>
        <Skeleton className="h-64 w-full" />
      </Pending>
    );
  }
  return (
    <MinistrySettingsSurface
      // Another Ministry's settings start clean.
      key={ministryId}
      ministryId={ministryId}
      general={general}
      modules={modules}
    >
      <Outlet />
    </MinistrySettingsSurface>
  );
}
