import { Popover as BasePopover } from "@base-ui/react/popover";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface AppPopoverProps {
	trigger: ReactNode;
	children: ReactNode;
	align?: "start" | "center" | "end";
	side?: "top" | "bottom" | "left" | "right";
	className?: string;
	triggerClassName?: string;
	triggerTitle?: string;
	ariaLabel?: string;
}

export function AppPopover({
	trigger,
	children,
	align = "end",
	side = "bottom",
	className,
	triggerClassName,
	triggerTitle,
	ariaLabel,
}: AppPopoverProps) {
	return (
		<BasePopover.Root>
			<BasePopover.Trigger
				aria-label={ariaLabel}
				title={triggerTitle}
				className={cn("inline-flex cursor-pointer items-center justify-center rounded-md", triggerClassName)}>
				{trigger}
			</BasePopover.Trigger>
			<BasePopover.Portal>
				<BasePopover.Positioner side={side} align={align} sideOffset={6} className="z-50">
					<BasePopover.Popup
						className={cn(
							"min-w-60 rounded-xl border border-neutral-200 bg-white p-3.5 text-sm text-neutral-900 shadow-lg outline-none",
							className,
						)}>
						{children}
					</BasePopover.Popup>
				</BasePopover.Positioner>
			</BasePopover.Portal>
		</BasePopover.Root>
	);
}
