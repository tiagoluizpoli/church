import { m } from '@church/i18n/messages';
import { AccountDeletionSection } from './account-deletion-section';
import type { AccountPageProps } from './account-page.types';
import { AccountPasswordSection } from './account-password-section';
import { AccountPhotoSection } from './account-photo-section';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';

/** "Minha conta" (W11): the account's name and email, read only, its photo, then its password and its deletion. */
export function AccountPage({
  userId,
  name,
  email,
  onDeleted,
}: AccountPageProps) {
  return (
    <WorkspacePage>
      {/* From lg up, who you are and the photo share a row. */}
      <div className="grid gap-4 lg:grid-cols-2">
        <WorkspaceIntroPanel
          title={m.account_page_title()}
          description={m.account_page_description()}
        >
          <dl className="flex flex-wrap gap-x-10 gap-y-3">
            <div className="min-w-0 space-y-1">
              <dt className="text-muted-foreground text-xs">
                {m.account_name_label()}
              </dt>
              <dd className="break-words font-medium text-sm">{name}</dd>
            </div>
            <div className="min-w-0 space-y-1">
              <dt className="text-muted-foreground text-xs">
                {m.account_email_label()}
              </dt>
              <dd className="break-all font-medium text-sm">{email}</dd>
            </div>
          </dl>
        </WorkspaceIntroPanel>
        <AccountPhotoSection userId={userId} name={name} />
      </div>
      <AccountPasswordSection email={email} />
      <AccountDeletionSection userId={userId} onDeleted={onDeleted} />
    </WorkspacePage>
  );
}
