import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface AppDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
}

export function AppDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
}: AppDialogProps) {
  return (
    <BaseDialog.Root open={open} onOpenChange={onOpenChange}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] transition-opacity" />
        <BaseDialog.Popup
          className={cn(
            'fixed left-1/2 top-1/2 z-50 w-[min(92vw,440px)] max-h-[85vh] -translate-x-1/2 -translate-y-1/2',
            'overflow-y-auto rounded-xl border border-neutral-200 bg-white p-5 shadow-xl outline-none',
            className
          )}
        >
          <div className="flex items-start justify-between gap-3 mb-3">
            <div>
              <BaseDialog.Title className="text-base font-semibold text-neutral-900">
                {title}
              </BaseDialog.Title>
              {description && (
                <BaseDialog.Description className="text-xs text-neutral-500 mt-0.5">
                  {description}
                </BaseDialog.Description>
              )}
            </div>
            <BaseDialog.Close
              aria-label="Close"
              className="rounded-md p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </BaseDialog.Close>
          </div>
          {children}
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}

export interface BottomSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
  className?: string;
}

export function BottomSheet({
  open,
  onOpenChange,
  title,
  children,
  className,
}: BottomSheetProps) {
  return (
    <BaseDialog.Root open={open} onOpenChange={onOpenChange}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="fixed inset-0 z-50 bg-black/35 transition-opacity" />
        <BaseDialog.Popup
          className={cn(
            'fixed inset-x-0 bottom-0 z-50 max-h-[82dvh] flex flex-col',
            'rounded-t-2xl border-t border-neutral-200 bg-white shadow-2xl outline-none pb-[env(safe-area-inset-bottom)]',
            className
          )}
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-200 shrink-0">
            <BaseDialog.Title className="text-sm font-semibold text-neutral-900">
              {title}
            </BaseDialog.Title>
            <BaseDialog.Close
              aria-label="Close properties"
              className="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </BaseDialog.Close>
          </div>
          <div className="overflow-y-auto px-4 py-3 flex-1">{children}</div>
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}
