import { m } from '@church/i18n/messages';
import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import type { PasswordInputProps } from '@/components/password-input.types';
import { Input } from '@/components/ui/input';

/** A password field with the eye that shows what was typed. */
export function PasswordInput(props: PasswordInputProps) {
  const [shown, setShown] = useState(false);

  return (
    <div className="relative">
      <Input
        {...props}
        type={shown ? 'text' : 'password'}
        className="pr-12 md:text-sm"
      />
      <button
        type="button"
        aria-label={m.auth_password_show()}
        aria-pressed={shown}
        aria-controls={props.id}
        onClick={() => setShown((value) => !value)}
        className="radius-control absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        {shown ? (
          <EyeOff aria-hidden="true" className="size-4" />
        ) : (
          <Eye aria-hidden="true" className="size-4" />
        )}
      </button>
    </div>
  );
}
