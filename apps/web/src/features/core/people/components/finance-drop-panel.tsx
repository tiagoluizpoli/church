import { m } from '@church/i18n/messages';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { CHURCH_ROLES } from '@/features/core/people/components/access-roles';
import type { ChurchRole } from '@/features/core/people/components/person-access-tab.types';
import { TakeRoleDialog } from '@/features/core/people/components/take-role-dialog';
import { authClient } from '@/lib/auth-client';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';

/**
 * Seu perfil Financeiro (spec #1551, section 10): Largar for whoever holds
 * Financeiro but can't open their own person page, where the Acesso tab offers
 * it to everyone else. The Owner and Admins open every page, a Leader their
 * own, so only a Finance-only holder sees it. Faturamento's route places it at
 * the foot of the page.
 */
export function FinanceDropPanel() {
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const { access, memberId } = useCallerCapabilities({ onlyWatches: true });
  const { data: session } = authClient.useSession();
  const holdsFinance =
    access.heldAnywhere({ permission: 'billing:bills.change' }) !== null;
  const opensOwnPage =
    access.heldAnywhere({ permission: 'core:people.view' }) !== null;
  if (!memberId || !holdsFinance || opensOwnPage) return null;
  const role: ChurchRole = 'finance';
  const { allows } = CHURCH_ROLES[role];

  return (
    <section
      aria-labelledby={titleId}
      className="surface-panel workspace-panel-lg space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 id={titleId} className="workspace-section-title">
            {m.billing_finance_role_title()}
          </h2>
          <p className="text-muted-foreground text-sm">{allows()}</p>
        </div>
        <Button
          variant="outline"
          className="min-h-11 md:min-h-0"
          onClick={() => setOpen(true)}
        >
          {m.person_access_drop()}
        </Button>
      </div>
      <TakeRoleDialog
        person={{ id: memberId, name: session?.user.name ?? '' }}
        access={{ isSelf: true, isOwner: false }}
        role={role}
        open={open}
        onOpenChange={setOpen}
      />
    </section>
  );
}
