import type {
  GetAssignmentDetail200,
  GetPublishedVolunteerSchedule200,
} from '@/infrastructure/api/churchAPI.schemas';

export type CachedMySchedule = Omit<
  GetPublishedVolunteerSchedule200,
  'counts' | 'next' | 'options'
> &
  Partial<
    Pick<GetPublishedVolunteerSchedule200, 'counts' | 'next' | 'options'>
  > & {
    fetchedAt: string;
  };

export type CachedAssignmentDetail = GetAssignmentDetail200 & {
  fetchedAt: string;
};
