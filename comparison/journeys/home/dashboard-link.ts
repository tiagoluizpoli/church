import { defineJourney, navigate } from '@/journey';

/** Leaf `home.dashboard-link`: an old /app/dashboard link moves to Home, keeping its message. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    navigate('/app/dashboard', 'open an old dashboard link'),
    navigate(
      '/app/dashboard?invitationDeclined=true',
      'open an old dashboard link with a message',
    ),
  ],
});
