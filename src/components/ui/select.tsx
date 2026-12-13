import { Select as BaseSelect } from '@base-ui/react/select';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SelectOption {
  value: string;
  label: string;
  group?: string;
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

function renderSelectItem(opt: SelectOption) {
  return (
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
  );
}

function groupOptions(options: SelectOption[]): Array<{ group?: string; items: SelectOption[] }> {
  const buckets = new Map<string, { group?: string; items: SelectOption[] }>();
  for (const opt of options) {
    const key = opt.group ?? '__ungrouped__';
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { group: opt.group, items: [] };
      buckets.set(key, bucket);
    }
    bucket.items.push(opt);
  }
  return Array.from(buckets.values());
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
  const hasGroups = options.some((o) => Boolean(o.group));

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
          <BaseSelect.Popup className="min-w-[var(--anchor-width)] max-h-72 overflow-y-auto rounded-lg border border-neutral-200 bg-white p-1 shadow-lg outline-none">
            <BaseSelect.List>
              {hasGroups
                ? groupOptions(options).map((bucket) =>
                    bucket.group ? (
                      <BaseSelect.Group key={bucket.group} className="not-first:mt-1 not-first:border-t not-first:border-neutral-100 not-first:pt-1">
                        <BaseSelect.GroupLabel className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                          {bucket.group}
                        </BaseSelect.GroupLabel>
                        {bucket.items.map(renderSelectItem)}
                      </BaseSelect.Group>
                    ) : (
                      bucket.items.map(renderSelectItem)
                    )
                  )
                : options.map(renderSelectItem)}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  );
}
