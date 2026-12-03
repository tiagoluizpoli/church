import type { GetAssignmentDetail200 } from '@/infrastructure/api/churchAPI.schemas';

export interface AssignmentDetailPageProps {
  assignmentId: string;
}

export interface FactProps {
  label: string;
  value: string;
}

export interface AssignmentFactsProps {
  detail: GetAssignmentDetail200;
}
