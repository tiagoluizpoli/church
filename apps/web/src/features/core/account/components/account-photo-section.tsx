import { m } from '@church/i18n/messages';
import { useQuery } from '@tanstack/react-query';
import { ImageUp, Trash2 } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { AccountPhotoSectionProps } from './account-page.types';
import { PhotoCropDialog } from './photo-crop-dialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { FormControlSizeProvider } from '@/components/ui/form-control-size';
import {
  photoErrorMessage,
  useAccountPhotoChanges,
} from '@/features/core/account/hooks/use-account-photo';
import {
  PHOTO_TYPES,
  preparePhoto,
} from '@/features/core/account/utils/prepare-photo';
import { useMediaQuery } from '@/hooks/use-media-query';
import { RetryAlert } from '@/shared/components/retry-alert';
import { accountPhotoQuery } from '@/shared/utils/account-photo-query';
import { formatVolunteerInitials } from '@/utils/format-volunteer-initials';

const MOBILE_QUERY = '(max-width: 767px)';
const TITLE_ID = 'account-photo-title';

/** Spec #1773 §8 and §9: add, change and remove the photo that replaces the initials. */
export function AccountPhotoSection({
  userId,
  name,
}: AccountPhotoSectionProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const [error, setError] = useState<string | null>(null);
  /** The checked picture, being framed before upload. */
  const [picked, setPicked] = useState<File | null>(null);
  const [checking, setChecking] = useState(false);
  const query = useQuery(accountPhotoQuery({ userId }));
  const { data } = query;
  const { upload, remove } = useAccountPhotoChanges(userId);
  const photoUrl = data?.photoUrl ?? null;
  const busy = checking || upload.isPending || remove.isPending;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setChecking(true);
    const prepared = await preparePhoto(file);
    setChecking(false);
    if (prepared.error !== undefined) setError(prepared.error);
    else setPicked(prepared.file);
  };

  const onFramed = (file: File) => {
    setPicked(null);
    upload.mutate(file, {
      onSuccess: () => toast.success(m.account_photo_updated()),
      onError: (cause) => setError(photoErrorMessage(cause)),
    });
  };

  const onRemove = () => {
    setError(null);
    remove.mutate(undefined, {
      onSuccess: () => toast(m.account_photo_removed()),
      onError: (cause) => setError(photoErrorMessage(cause)),
    });
  };

  return (
    <FormControlSizeProvider size={isMobile ? 'touch' : 'default'}>
      <section
        aria-labelledby={TITLE_ID}
        className="surface-panel workspace-panel-lg space-y-5"
      >
        <div className="workspace-section-header">
          <h2 id={TITLE_ID} className="workspace-section-title">
            {m.account_photo_title()}
          </h2>
          <p className="workspace-section-description">
            {m.account_photo_description()}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-5">
          <Avatar className="size-20" data-testid="account-photo">
            {/* Always mounted, so a removal brings the initials back. */}
            <AvatarImage
              src={photoUrl ?? undefined}
              alt={m.account_photo_current()}
            />
            <AvatarFallback className="bg-primary/12 font-medium text-2xl text-primary">
              {formatVolunteerInitials({ volunteerName: name })}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1 space-y-3">
            {query.isError && !data ? (
              <RetryAlert
                message={m.account_photo_load_error()}
                testId="account-photo-load-error"
                disabled={query.isFetching}
                onRetry={() => query.refetch()}
              />
            ) : !data ? null : (
              // Unknown until read: adding would hide a photo others still see.
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  // A native disabled button drops the keyboard, and the frame
                  // window would have nothing to give it back to.
                  disabled={busy}
                  focusableWhenDisabled
                  className="aria-disabled:opacity-50"
                  aria-describedby={error ? errorId : undefined}
                  onClick={() => inputRef.current?.click()}
                >
                  <ImageUp aria-hidden />
                  {photoUrl ? m.account_photo_replace() : m.account_photo_add()}
                </Button>
                {photoUrl ? (
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={busy}
                    onClick={onRemove}
                  >
                    <Trash2 aria-hidden />
                    {m.account_photo_remove()}
                  </Button>
                ) : null}
              </div>
            )}
            <p className="text-muted-foreground text-sm">
              {m.account_photo_formats()}
            </p>
            {error ? (
              <p id={errorId} role="alert" className="text-destructive text-sm">
                {error}
              </p>
            ) : null}
          </div>
        </div>
        <PhotoCropDialog
          file={picked}
          name={name}
          onConfirm={onFramed}
          onCancel={() => setPicked(null)}
        />
        <input
          ref={inputRef}
          type="file"
          accept={PHOTO_TYPES.join(',')}
          aria-label={m.account_photo_file()}
          className="hidden"
          onChange={(event) => {
            void onFile(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
      </section>
    </FormControlSizeProvider>
  );
}
