import { openUsualSetup } from '../_usual-setup';
import { act, defineJourney, signInAs } from '@/journey';

/** Leaf `usual-setup.no-templates.leader`: no Event template, and a leader cannot make one. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    // Setup: the Church admin deletes every Event template.
    act('delete every Event template', async ({ api }) => {
      const list = await api('/api/v1/admin/event-templates');
      const { templates } = (await list.json()) as {
        templates: { id: string }[];
      };
      for (const { id } of templates) {
        const deleted = await api(`/api/v1/admin/event-templates/${id}`, {
          method: 'DELETE',
        });
        if (!deleted.ok()) throw new Error(`delete ${id}: ${deleted.status()}`);
      }
    }),
    signInAs('leader'),
    openUsualSetup('Kids'),
  ],
});
