import { Menu as BaseMenu } from '@base-ui/react/menu';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface MenuAction {
  id: string;
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  destructive?: boolean;
}

export interface AppMenuProps {
  trigger: ReactNode;
  items: MenuAction[];
  align?: 'start' | 'center' | 'end';
  side?: 'top' | 'bottom' | 'left' | 'right';
  triggerClassName?: string;
  ariaLabel?: string;
}

export function AppMenu({
  trigger,
  items,
  align = 'start',
  side = 'bottom',
  triggerClassName,
  ariaLabel,
}: AppMenuProps) {
  return (
    <BaseMenu.Root>
      <BaseMenu.Trigger
        aria-label={ariaLabel}
        className={cn('inline-flex items-center justify-center cursor-pointer', triggerClassName)}
      >
        {trigger}
      </BaseMenu.Trigger>
      <BaseMenu.Portal>
        <BaseMenu.Positioner side={side} align={align} sideOffset={6} className="z-50">
          <BaseMenu.Popup className="min-w-40 rounded-lg border border-neutral-200 bg-white p-1 shadow-lg outline-none">
            {items.map((item) => (
              <BaseMenu.Item
                key={item.id}
                onClick={item.onSelect}
                className={cn(
                  'flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer outline-none select-none',
                  'data-[highlighted]:bg-neutral-100',
                  item.destructive ? 'text-red-600 data-[highlighted]:bg-red-50' : 'text-neutral-800'
                )}
              >
                {item.icon}
                <span>{item.label}</span>
              </BaseMenu.Item>
            ))}
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  );
}
