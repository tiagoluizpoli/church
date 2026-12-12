import {
  fillField,
  openIdentity,
  saveChanges,
  saveRefused,
} from '../_shared/identity';
import { signInByForm } from '../_shared/sign-in';
import { act, defineJourney, navigate, signInAs } from '@/journey';

/** Leaf `church-legal-profile.cnpj-taken`: Igreja Colheita already holds the CNPJ. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    // Setup: Igreja Colheita's ChurchAdmin gives it a CNPJ.
    act('sign in as Igreja Colheita’s admin', (context) =>
      signInByForm(context, 'priscila.almeida@igreja-colheita.test'),
    ),
    navigate('/app/church-identity', 'open Colheita’s Identidade da igreja'),
    act('fill Colheita’s legal details', async ({ page }) => {
      await page
        .getByRole('textbox', { name: 'Razão social', exact: true })
        .fill('Igreja Colheita');
      await page
        .getByRole('textbox', { name: 'CNPJ', exact: true })
        .fill('11.444.777/0001-61');
    }),
    saveChanges('save Colheita’s legal details'),
    signInAs('church-owner'),
    openIdentity(),
    fillField('CNPJ', '11.444.777/0001-61'),
    saveRefused(),
  ],
});
