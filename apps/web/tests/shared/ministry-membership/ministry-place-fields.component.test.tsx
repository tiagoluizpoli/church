import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MinistryPlaceFields } from '@/shared/ministry-membership/ministry-place-fields';
import { callerCapabilitiesState } from '@/tests/setup/caller-capabilities';
import { renderWithProviders } from '@/tests/setup/render';

const church = vi.hoisted(() => ({ schedulingOff: false }));

vi.mock('@/utils/api-instances', () => ({
  adminApi: {
    listMinistryRoles: async () => ({ roles: [{ id: 'r-1', name: 'Baixo' }] }),
  },
}));
vi.mock('@/shared/hooks/use-caller-capabilities', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/shared/hooks/use-caller-capabilities')
  >()),
  useCallerCapabilities: () =>
    callerCapabilitiesState({ isChurchAdmin: true, ...church }),
}));

interface ShowInput {
  ministryId: string;
}

const show = ({ ministryId }: ShowInput) =>
  renderWithProviders(
    <MinistryPlaceFields
      ministryId={ministryId}
      level={{ mode: 'choose', value: 'volunteer', onChange: vi.fn() }}
      roles={{ value: [], onChange: vi.fn() }}
    />,
  );

beforeEach(() => {
  church.schedulingOff = false;
});

describe("a person's place in a Ministry", () => {
  it('speaks of the schedules while Scheduling is on', async () => {
    show({ ministryId: 'm-1' });

    expect(
      await screen.findByRole('group', { name: 'Funções na escala' }),
    ).toBeVisible();
    expect(
      screen.getByRole('radio', { name: 'Voluntário' }),
    ).toHaveAccessibleDescription(
      'Entra nas escalas pelas funções que você marcar.',
    );
    expect(
      screen.getByRole('radio', { name: 'Líder do ministério' }),
    ).toHaveAccessibleDescription(
      'Monta as escalas e cuida das pessoas deste ministério.',
    );
  });

  it.each([
    'm-1',
    '',
  ])('leaves them out while it is off (Ministry "%s")', async (ministryId) => {
    church.schedulingOff = true;
    show({ ministryId });

    expect(await screen.findByRole('group', { name: 'Funções' })).toBeVisible();
    expect(
      screen.getByRole('radio', { name: 'Voluntário' }),
    ).toHaveAccessibleDescription('Serve nas funções que você marcar.');
    expect(
      screen.getByRole('radio', { name: 'Líder do ministério' }),
    ).toHaveAccessibleDescription('Cuida das pessoas deste ministério.');
    expect(document.body).not.toHaveTextContent(/escala/i);
  });
});
