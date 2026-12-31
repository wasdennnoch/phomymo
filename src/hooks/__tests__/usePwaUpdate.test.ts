import { act, renderHook } from "@testing-library/react";
import type { MouseEvent } from "react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RegisterSWOptions } from "vite-plugin-pwa/types";
import { getDefaultLabelSize, useDesignStore } from "@/stores/useDesignStore";
import { usePrinterStore } from "@/stores/usePrinterStore";
import { usePwaUpdate } from "../usePwaUpdate";

const setNeedRefreshMock = vi.fn();
const updateServiceWorkerMock = vi.fn<(reloadPage?: boolean) => Promise<void>>(async () => undefined);
let mockNeedRefresh = false;
let capturedOptions: RegisterSWOptions | undefined;

vi.mock("virtual:pwa-register/react", () => ({
	useRegisterSW: (options?: RegisterSWOptions) => {
		capturedOptions = options;
		return {
			needRefresh: [mockNeedRefresh, setNeedRefreshMock],
			offlineReady: [false, vi.fn()],
			updateServiceWorker: updateServiceWorkerMock,
		};
	},
}));

describe("usePwaUpdate", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockNeedRefresh = false;
		capturedOptions = undefined;
		usePrinterStore.setState({ printing: false });
		useDesignStore.setState({
			elements: [],
			labelSize: getDefaultLabelSize(),
			currentDesignName: "Untitled Label",
			persistCurrentDesign: true,
		});
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it("dismisses update toast when needRefresh is false", () => {
		const dismissSpy = vi.spyOn(toast, "dismiss").mockImplementation(() => "");
		renderHook(() => usePwaUpdate());
		expect(dismissSpy).toHaveBeenCalledWith("pwa-update-available");
	});

	it("shows a persistent toast with Reload and Dismiss actions and warns when persistence is off", () => {
		const infoSpy = vi.spyOn(toast, "info").mockImplementation(() => "id");
		const warnSpy = vi.spyOn(toast, "warning").mockImplementation(() => "id");
		mockNeedRefresh = true;

		const { rerender } = renderHook(() => usePwaUpdate());
		expect(infoSpy).toHaveBeenCalledWith(
			"Phomymo update available",
			expect.objectContaining({
				id: "pwa-update-available",
				description: "Reload to apply the latest version.",
				duration: Infinity,
			}),
		);

		const callOptions = infoSpy.mock.calls[0][1]!;
		const action = callOptions.action as { label: string; onClick: (event: MouseEvent<HTMLButtonElement>) => void };
		const cancel = callOptions.cancel as { label: string; onClick: () => void };

		// Blocks reload while a print job is active and keeps the toast open
		usePrinterStore.setState({ printing: true });
		const preventDefault = vi.fn();
		action.onClick({ preventDefault } as unknown as MouseEvent<HTMLButtonElement>);
		expect(preventDefault).toHaveBeenCalled();
		expect(updateServiceWorkerMock).not.toHaveBeenCalled();
		expect(warnSpy).toHaveBeenCalledWith("Finish printing before reloading to update", { id: "pwa-update-busy" });

		// Reloads once printing is finished
		usePrinterStore.setState({ printing: false });
		action.onClick({ preventDefault: vi.fn() } as unknown as MouseEvent<HTMLButtonElement>);
		expect(updateServiceWorkerMock).toHaveBeenCalledWith(true);

		// Dismiss clears needRefresh
		cancel.onClick();
		expect(setNeedRefreshMock).toHaveBeenCalledWith(false);

		// Warns when current design will not persist across reload
		infoSpy.mockClear();
		act(() => {
			useDesignStore.getState().setPersistCurrentDesign(false);
			useDesignStore.getState().addText({ text: "Unsaved" });
		});
		rerender();
		expect(infoSpy).toHaveBeenCalledWith(
			"Phomymo update available",
			expect.objectContaining({
				description: "Reload to apply the update. Your current design will be lost.",
			}),
		);
	});

	it("checks for updates periodically and when returning to the tab, skipping when waiting or offline", () => {
		vi.useFakeTimers();
		const updateMock = vi.fn(async () => undefined);
		const registration = { update: updateMock, waiting: null } as unknown as ServiceWorkerRegistration;

		const { unmount } = renderHook(() => usePwaUpdate());
		capturedOptions?.onRegisteredSW?.("/sw.js", registration);

		vi.advanceTimersByTime(60 * 60 * 1000);
		expect(updateMock).toHaveBeenCalledTimes(1);

		Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
		document.dispatchEvent(new Event("visibilitychange"));
		expect(updateMock).toHaveBeenCalledTimes(2);

		// Skips when an update is already waiting
		const waitingReg = { update: updateMock, waiting: {} } as unknown as ServiceWorkerRegistration;
		capturedOptions?.onRegisteredSW?.("/sw.js", waitingReg);
		document.dispatchEvent(new Event("visibilitychange"));
		expect(updateMock).toHaveBeenCalledTimes(2);

		// Skips when offline
		capturedOptions?.onRegisteredSW?.("/sw.js", registration);
		const prevOnLine = navigator.onLine;
		Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
		try {
			document.dispatchEvent(new Event("visibilitychange"));
			expect(updateMock).toHaveBeenCalledTimes(2);
		} finally {
			Object.defineProperty(navigator, "onLine", { value: prevOnLine, configurable: true });
		}

		unmount();
		capturedOptions?.onRegisteredSW?.("/sw.js", registration);
		vi.advanceTimersByTime(60 * 60 * 1000);
		expect(updateMock).toHaveBeenCalledTimes(2);
	});
});
