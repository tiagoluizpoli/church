import { createContext, type ReactNode, useContext } from 'react';
import type { NotificationCatalog } from '@/shared/components/notification-catalog.types';

const NotificationCatalogContext = createContext<
  NotificationCatalog | undefined
>(undefined);

interface NotificationCatalogProviderProps {
  /** A module constant: a new object each render would re-render every reader. */
  catalog: NotificationCatalog;
  children: ReactNode;
}

/** Hands the bell, Home and the Notifications page every Module's notice words. */
export function NotificationCatalogProvider({
  catalog,
  children,
}: NotificationCatalogProviderProps) {
  return (
    <NotificationCatalogContext.Provider value={catalog}>
      {children}
    </NotificationCatalogContext.Provider>
  );
}

/** The Modules' words, links and actions for each notice kind. */
export function useNotificationCatalog(): NotificationCatalog {
  const catalog = useContext(NotificationCatalogContext);
  // Throws rather than falling back, so a missing provider is never read as an unknown kind.
  if (catalog === undefined) {
    throw new Error(
      'useNotificationCatalog must be used within a NotificationCatalogProvider',
    );
  }
  return catalog;
}
