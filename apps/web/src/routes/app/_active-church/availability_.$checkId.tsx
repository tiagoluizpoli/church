import { createFileRoute } from '@tanstack/react-router';
import { AvailabilityDetailPage } from '@/features/scheduling/volunteers/components/availability-detail-page';

export const Route = createFileRoute(
  '/app/_active-church/availability_/$checkId',
)({
  component: AvailabilityCheckPage,
});

function AvailabilityCheckPage() {
  const { checkId } = Route.useParams();
  const navigate = Route.useNavigate();
  return (
    <AvailabilityDetailPage
      key={checkId}
      checkId={checkId}
      onAnswered={() =>
        navigate({ to: '/app/availability', search: { answered: checkId } })
      }
    />
  );
}
