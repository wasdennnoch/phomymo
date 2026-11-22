import { Select as BaseSelect } from '@base-ui/react/select';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SelectOption {
  value: string;
  label: string;
}

export interface AppSelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  ariaLabel?: string;
  className?: string;
  placeholder?: string;
  id?: string;
}

export function AppSelect({
  value,
  onValueChange,
  options,
  ariaLabel,
  className,
  placeholder,
  id,
}: AppSelectProps) {
  const selectedLabel = options.find((o) => o.value === value)?.label ?? placeholder ?? value;

  return (
    <BaseSelect.Root
      value={value}
      onValueChange={(next) => {
        if (typeof next === 'string') onValueChange(next);
      }}
    >
      <BaseSelect.Trigger
        id={id}
        aria-label={ariaLabel}
        className={cn(
          'inline-flex h-8 w-full items-center justify-between gap-2 rounded-md border border-neutral-300 bg-white px-2.5 text-xs font-medium text-neutral-900',
          'hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/20 cursor-pointer',
          className
        )}
      >
        <span className="truncate">{selectedLabel}</span>
        <BaseSelect.Icon className="shrink-0 text-neutral-500">
          <ChevronDown className="h-3.5 w-3.5" />
        </BaseSelect.Icon>
      </BaseSelect.Trigger>
      <BaseSelect.Portal>
        <BaseSelect.Positioner sideOffset={4} className="z-50">
          <BaseSelect.Popup className="min-w-[var(--anchor-width)] max-h-64 overflow-y-auto rounded-lg border border-neutral-200 bg-white p-1 shadow-lg outline-none">
            <BaseSelect.List>
              {options.map((opt) => (
                <BaseSelect.Item
                  key={opt.value}
                  value={opt.value}
                  className={cn(
                    'flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs text-neutral-800 cursor-pointer outline-none select-none',
                    'data-[highlighted]:bg-neutral-100 data-[selected]:font-semibold'
                  )}
                >
                  <BaseSelect.ItemText>{opt.label}</BaseSelect.ItemText>
                  <BaseSelect.ItemIndicator>
                    <Check className="h-3.5 w-3.5 text-neutral-900" />
                  </BaseSelect.ItemIndicator>
                </BaseSelect.Item>
              ))}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  );
}
