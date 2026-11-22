import { Popover as BasePopover } from '@base-ui/react/popover';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface AppPopoverProps {
  trigger: ReactNode;
  children: ReactNode;
  align?: 'start' | 'center' | 'end';
  side?: 'top' | 'bottom' | 'left' | 'right';
  className?: string;
  triggerClassName?: string;
  ariaLabel?: string;
}

export function AppPopover({
  trigger,
  children,
  align = 'end',
  side = 'bottom',
  className,
  triggerClassName,
  ariaLabel,
}: AppPopoverProps) {
  return (
    <BasePopover.Root>
      <BasePopover.Trigger
        aria-label={ariaLabel}
        className={cn(
          'inline-flex items-center justify-center rounded-md cursor-pointer',
          triggerClassName
        )}
      >
        {trigger}
      </BasePopover.Trigger>
      <BasePopover.Portal>
        <BasePopover.Positioner side={side} align={align} sideOffset={6} className="z-50">
          <BasePopover.Popup
            className={cn(
              'rounded-xl border border-neutral-200 bg-white p-3.5 shadow-lg outline-none text-sm text-neutral-900 min-w-60',
              className
            )}
          >
            {children}
          </BasePopover.Popup>
        </BasePopover.Positioner>
      </BasePopover.Portal>
    </BasePopover.Root>
  );
}
