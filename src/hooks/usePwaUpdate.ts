import { useEffect, useRef } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";
import { toast } from "sonner";
import { useDesignStore } from "@/stores/useDesignStore";
import { usePrinterStore } from "@/stores/usePrinterStore";

const UPDATE_TOAST_ID = "pwa-update-available";
const UPDATE_BUSY_TOAST_ID = "pwa-update-busy";
const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

function checkForUpdate(registration: ServiceWorkerRegistration | null): void {
	if (!registration || registration.waiting || !navigator.onLine) return;
	void registration.update().catch(() => undefined);
}

export function usePwaUpdate(): void {
	const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
	const persistCurrentDesign = useDesignStore(s => s.persistCurrentDesign);
	const hasElements = useDesignStore(s => s.elements.length > 0);

	const {
		needRefresh: [needRefresh, setNeedRefresh],
		updateServiceWorker,
	} = useRegisterSW({
		onRegisteredSW: (_swScriptUrl, registration) => {
			registrationRef.current = registration ?? null;
		},
	});

	useEffect(() => {
		const intervalId = window.setInterval(() => checkForUpdate(registrationRef.current), UPDATE_CHECK_INTERVAL_MS);
		const onVisibilityChange = () => {
			if (document.visibilityState === "visible") {
				checkForUpdate(registrationRef.current);
			}
		};
		document.addEventListener("visibilitychange", onVisibilityChange);
		return () => {
			window.clearInterval(intervalId);
			document.removeEventListener("visibilitychange", onVisibilityChange);
		};
	}, []);

	useEffect(() => {
		if (!needRefresh) {
			toast.dismiss(UPDATE_TOAST_ID);
			return;
		}

		const description =
			!persistCurrentDesign && hasElements
				? "Reload to apply the update. Your current design will be lost."
				: "Reload to apply the latest version.";

		toast.info("Phomymo update available", {
			id: UPDATE_TOAST_ID,
			description,
			duration: Infinity,
			action: {
				label: "Reload",
				onClick: event => {
					if (usePrinterStore.getState().printing) {
						event.preventDefault();
						toast.warning("Finish printing before reloading to update", { id: UPDATE_BUSY_TOAST_ID });
						return;
					}
					void updateServiceWorker(true);
				},
			},
			cancel: {
				label: "Dismiss",
				onClick: () => setNeedRefresh(false),
			},
			onDismiss: () => setNeedRefresh(false),
		});
	}, [needRefresh, persistCurrentDesign, hasElements, setNeedRefresh, updateServiceWorker]);
}
