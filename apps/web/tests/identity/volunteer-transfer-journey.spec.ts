import { m } from '@church/i18n/messages';
import { expect, test } from '@playwright/test';
import {
  assignBuilderPath,
  newPersonaContext,
  requirementCellTestId,
} from '@/tests/fixtures/journeys/assign-church';
import {
  type AcceptMinistryInvitationOutcome,
  fetchActiveChurchStatus,
  fetchVolunteerMinistryOptions,
  mintMinistryInvitationAs,
  signIn,
} from '@/tests/fixtures/journeys/identity-actions';
import { loadVolunteerTransferJourney } from '@/tests/fixtures/journeys/volunteer-transfer';

const PT = { locale: 'pt-BR' } as const;

// #65 — proves the hardest identity journey end to end: a User who is an
// active Volunteer of Church B accepts a paired Church and Ministry Invitation
// from Church A. The Church half lands and the Ministry half stays pending (the
// church-only partial acceptance, spec §7.5). Later the User reopens that
// pending paired invitation, the way into a Volunteer Transfer that survives
// direct add (#1447, spec #1421: owner decision 2026-12-05), walks all three
// confirmation layers (spec §8.7 — move, review the real impact,
// re-authenticate + type the destination Church name), and ends up an active
// Volunteer of Church A with Church B's schedule showing the vacated seat.
//
// The journey owns both Churches (the `volunteer-transfer` recipe): the
// transferee is an active Volunteer of Church B only, holding a future
// Assignment on Church B's one seat, and not yet in Church A. The paired
// invitation, its partial acceptance and the transfer stay product-driven.
interface ConfirmTransferOutcome {
  kind: string;
  destinationVolunteerId?: string;
}

test.describe('#65 — a Volunteer transfers between Churches', () => {
  test('a Church B Volunteer accepts only the Church half of a Church A invitation, later reopens its pending Ministry half, walks all three confirmation layers, and Church B is left with the vacated seat', async ({
    browser,
    page,
  }, testInfo) => {
    const journey = loadVolunteerTransferJourney({ testInfo });
    const transferee = journey.churchB.personas.transferee;
    const churchAName = journey.churchA.church.name;
    const churchBName = journey.churchB.church.name;
    const churchAMinistry = journey.churchA.ministries.worship;
    const churchBMinistry = journey.churchB.ministries.hospitality;
    const churchBRole = churchBMinistry.roles.porter;
    const { seat } = journey;

    // Before anything moves, Church B's schedule shows the transferee filling
    // the seat: 1/1 with exactly one chip — so the 0/1 at the end is the
    // transfer's doing, not the starting state.
    const churchBAdminContext = await newPersonaContext({
      browser,
      persona: journey.churchB.personas.admin,
    });
    try {
      const churchBAdminPage = await churchBAdminContext.newPage();
      const seatBuilderPath = assignBuilderPath({
        ministryId: churchBMinistry.id,
        cycleId: seat.cycle.id,
      });
      const seatCellTestId = requirementCellTestId({
        requirementId: seat.event.requirements.porter.id,
      });
      await churchBAdminPage.goto(seatBuilderPath);
      await expect(churchBAdminPage.getByTestId('cycle-builder')).toBeVisible({
        timeout: 15_000,
      });
      const filledSeat = churchBAdminPage.getByTestId(seatCellTestId);
      await expect(filledSeat).toContainText('1/1');
      await expect(filledSeat.getByTestId('assignment-chip')).toHaveCount(1);

      // Church A's ChurchAdmin invites the transferee through the product;
      // they are not in Church A yet, so the Ministry Invitation rides on a
      // Church Invitation (paired, "chained").
      const pairedInvitation = await mintMinistryInvitationAs({
        persona: journey.churchA.personas.admin,
        ministryId: churchAMinistry.id,
        email: transferee.email,
        roleIds: [churchAMinistry.roles.usher.id],
      });
      expect(pairedInvitation.kind).toBe('chained');
      const invitationPath = `/app/invitations/ministry/${pairedInvitation.id}`;
      const acceptPath = `/redemption/ministry/${pairedInvitation.id}/accept`;

      // The church-only partial acceptance: the transferee volunteers in
      // Church B, so accepting joins Church A as a member and leaves the
      // Ministry half pending. They choose to stay a member for now.
      await page.goto(pairedInvitation.redemptionPath);
      await page
        .getByRole('link', { name: m.join_sign_in_to_review({}, PT) })
        .click();
      await expect(page).toHaveURL(/\/login(\?.*)?$/);
      await signIn({ page, persona: transferee });
      await expect(page).toHaveURL(new RegExp(`${invitationPath}$`));
      await expect(
        page.getByRole('heading', {
          level: 1,
          name: m.ministry_invitation_bundle_title(
            { churchName: churchAName },
            PT,
          ),
        }),
      ).toBeVisible();
      const [partialResponse] = await Promise.all([
        page.waitForResponse((response) => response.url().endsWith(acceptPath)),
        page
          .getByRole('button', { name: m.ministry_invitation_accept({}, PT) })
          .click(),
      ]);
      const partialOutcome =
        (await partialResponse.json()) as AcceptMinistryInvitationOutcome;
      expect(partialOutcome.kind).toBe('church-only');
      await page
        .getByRole('button', {
          name: m.volunteer_transfer_continue_as_member(
            { churchName: churchAName },
            PT,
          ),
        })
        .click();
      await expect(page).toHaveURL(/:\d+\/app(\?.*)?$/);
      expect(
        await fetchActiveChurchStatus({ request: page.request }),
      ).toMatchObject({
        status: 'resolved',
        churchId: journey.churchA.church.id,
      });
      // Later, the transferee reopens the paired invitation: its Ministry
      // half is still pending, and the Church half is already theirs.
      await page.goto(invitationPath);
      await expect(
        page.getByRole('heading', {
          level: 1,
          name: m.ministry_invitation_bundle_title(
            { churchName: churchAName },
            PT,
          ),
        }),
      ).toBeVisible();
      await expect(
        page.getByText(m.ministry_invitation_church_access_existing({}, PT)),
      ).toBeVisible();

      const [acceptResponse] = await Promise.all([
        page.waitForResponse((response) => response.url().endsWith(acceptPath)),
        page
          .getByRole('button', { name: m.ministry_invitation_accept({}, PT) })
          .click(),
      ]);
      const acceptOutcome =
        (await acceptResponse.json()) as AcceptMinistryInvitationOutcome;
      expect(acceptOutcome.kind).toBe('church-only');
      expect(acceptOutcome.sourceChurchName).toBe(churchBName);
      expect(acceptOutcome.destinationChurchName).toBe(churchAName);

      // AC — the split result names both Churches and offers the transfer.
      await expect(
        page.getByRole('heading', {
          name: m.volunteer_transfer_split_title(
            { churchName: churchAName },
            PT,
          ),
        }),
      ).toBeVisible();
      // Church B is the *source*: the exact sentence naming both Churches in
      // their roles keeps this from passing against a mislabeled split.
      await expect(
        page.getByText(
          m.volunteer_transfer_split_current(
            {
              sourceChurchName: churchBName,
              destinationChurchName: churchAName,
            },
            PT,
          ),
        ),
      ).toBeVisible();
      const moveButton = page.getByRole('button', {
        name: m.volunteer_transfer_move_action({}, PT),
      });
      await expect(moveButton).toBeVisible();
      await expect(
        page.getByRole('button', {
          name: m.volunteer_transfer_continue_as_member(
            { churchName: churchAName },
            PT,
          ),
        }),
      ).toBeVisible();

      // Layer 1 — choose the move.
      await moveButton.click();

      // Layer 2 — review the *actual* affected memberships and assignments.
      await expect(
        page.getByRole('heading', {
          name: m.volunteer_transfer_review_title({}, PT),
        }),
      ).toBeVisible();
      await expect(page.getByText(churchBMinistry.name)).toBeVisible();
      await expect(page.getByText(seat.event.title)).toBeVisible();
      await expect(page.getByText(churchBRole.name)).toBeVisible();
      await page.getByRole('checkbox').click();
      await page
        .getByRole('button', { name: m.volunteer_transfer_continue({}, PT) })
        .click();

      // Layer 3 — re-authenticate and type the destination Church name.
      await expect(
        page.getByRole('heading', {
          name: m.volunteer_transfer_confirm_title({}, PT),
        }),
      ).toBeVisible();
      await page
        .getByLabel(m.volunteer_transfer_password_label({}, PT), {
          exact: true,
        })
        .fill(transferee.password);
      await page
        .getByLabel(
          m.volunteer_transfer_type_name({ churchName: churchAName }, PT),
        )
        .fill(churchAName);

      const [confirmResponse] = await Promise.all([
        page.waitForResponse((response) =>
          response
            .url()
            .endsWith(`/redemption/transfer/${pairedInvitation.id}/confirm`),
        ),
        page
          .getByRole('button', {
            name: m.volunteer_transfer_confirm_title({}, PT),
          })
          .click(),
      ]);
      const confirmOutcome =
        (await confirmResponse.json()) as ConfirmTransferOutcome;
      expect(confirmOutcome.kind).toBe('transferred');
      expect(confirmOutcome.destinationVolunteerId).toEqual(expect.any(String));

      // The continuation makes the destination Church (A) active and lands
      // on Home, so the dual-membership User is not asked to choose.
      await expect(page).toHaveURL(/:\d+\/app(\?.*)?$/);

      expect(
        await fetchActiveChurchStatus({ request: page.request }),
      ).toMatchObject({
        status: 'resolved',
        churchId: journey.churchA.church.id,
      });

      // The transferred User is now an active Volunteer of Church A.
      const ministryOptions = await fetchVolunteerMinistryOptions({
        request: page.request,
      });
      expect(ministryOptions.map((option) => option.id)).toContain(
        churchAMinistry.id,
      );

      // AC — Church B's schedule visibly shows the hole where the transferred
      // Volunteer used to be: no assignment chip, the requirement back to 0/1.
      await churchBAdminPage.goto(seatBuilderPath);
      await expect(churchBAdminPage.getByTestId('cycle-builder')).toBeVisible({
        timeout: 15_000,
      });
      const requirement = churchBAdminPage.getByTestId(seatCellTestId);
      await expect(requirement).toContainText('0/1');
      await expect(requirement.getByTestId('assignment-chip')).toHaveCount(0);
    } finally {
      await churchBAdminContext.close();
    }
  });
});
