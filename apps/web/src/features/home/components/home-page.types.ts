import type { HomeSearch } from '@/features/home/lib/home-search';

export interface HomePageProps {
  search: HomeSearch;
}

export interface HomeBannersProps {
  search: HomeSearch;
}

export interface PlainWelcomeProps {
  churchId: string;
}
