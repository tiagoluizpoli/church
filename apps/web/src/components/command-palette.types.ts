import type * as React from 'react';

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export interface CommandItem {
  label: () => string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
}
