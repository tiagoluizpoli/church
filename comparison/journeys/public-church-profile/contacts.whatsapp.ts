import { openedByDevice } from '../_shared/public';
import { act, defineJourney, navigate } from '@/journey';

const whatsapp = (page: import('@playwright/test').Page) =>
  page.getByRole('link', { name: /WhatsApp · Secretaria$/ });

/** Leaf `public-church-profile.contacts.whatsapp`: the number opens WhatsApp, “Ligar” calls. */
export default defineJourney({
  persona: 'signed-out',
  viewport: 'phone',
  steps: [
    navigate('/igreja-semente', 'open Igreja Semente’s page'),
    act('tap the WhatsApp number', ({ page }) =>
      openedByDevice(page, whatsapp(page)),
    ),
    navigate('/igreja-semente', 'come back to the page'),
    act('tap Ligar', ({ page }) =>
      openedByDevice(page, page.getByRole('link', { name: /^Ligar para / })),
    ),
  ],
});
