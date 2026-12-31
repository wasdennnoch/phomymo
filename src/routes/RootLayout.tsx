import { Outlet } from "@tanstack/react-router";
import { Toaster } from "sonner";
import { AppHeader } from "@/components/layout/AppHeader";
import { usePrinterAlerts } from "@/hooks/usePrinterAlerts";
import { usePwaUpdate } from "@/hooks/usePwaUpdate";

export function RootLayout() {
	usePrinterAlerts();
	usePwaUpdate();

	return (
		<div className="flex h-dvh w-screen flex-col overflow-hidden bg-neutral-100 text-neutral-900">
			<AppHeader />
			<main className="flex min-h-0 flex-1 overflow-hidden">
				<Outlet />
			</main>
			<Toaster position="bottom-center" richColors closeButton swipeDirections={["bottom", "left", "right"]} />
		</div>
	);
}
