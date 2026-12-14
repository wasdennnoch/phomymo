import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface AppDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: string;
	description?: string;
	children: ReactNode;
	className?: string;
}

export function AppDialog({ open, onOpenChange, title, description, children, className }: AppDialogProps) {
	return (
		<BaseDialog.Root open={open} onOpenChange={onOpenChange}>
			<BaseDialog.Portal>
				<BaseDialog.Backdrop className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] transition-opacity" />
				<BaseDialog.Popup
					className={cn(
						"fixed top-1/2 left-1/2 z-50 max-h-[85vh] w-[min(92vw,440px)] -translate-x-1/2 -translate-y-1/2",
						"overflow-y-auto rounded-xl border border-neutral-200 bg-white p-5 shadow-xl outline-none",
						className,
					)}>
					<div className="mb-3 flex items-start justify-between gap-3">
						<div>
							<BaseDialog.Title className="text-base font-semibold text-neutral-900">{title}</BaseDialog.Title>
							{description && (
								<BaseDialog.Description className="mt-0.5 text-xs text-neutral-500">
									{description}
								</BaseDialog.Description>
							)}
						</div>
						<BaseDialog.Close
							aria-label="Close"
							className="cursor-pointer rounded-md p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900">
							<X className="h-4 w-4" />
						</BaseDialog.Close>
					</div>
					{children}
				</BaseDialog.Popup>
			</BaseDialog.Portal>
		</BaseDialog.Root>
	);
}
