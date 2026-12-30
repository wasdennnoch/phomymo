import { useEffect, useRef } from "react";
import { toast } from "sonner";
import type { PrinterInfo } from "@/core/printers/types";
import { usePrinterStore } from "@/stores/usePrinterStore";

interface AlertFlags {
	coverOpen: boolean;
	overheat: boolean;
	ribbonError: boolean;
	consumableError: boolean;
	paperOut: boolean;
	lowBattery: boolean;
	chargingBlocked: boolean;
}

const EMPTY_FLAGS: AlertFlags = {
	coverOpen: false,
	overheat: false,
	ribbonError: false,
	consumableError: false,
	paperOut: false,
	lowBattery: false,
	chargingBlocked: false,
};

function toAlertFlags(info: PrinterInfo): AlertFlags {
	return {
		coverOpen: info.cover === "open",
		overheat: info.overheat === true,
		ribbonError: info.ribbonError === true,
		consumableError: info.consumableError === true,
		paperOut: info.paper === "out",
		lowBattery: info.battery !== null && (info.battery < 0 || info.battery <= 10),
		chargingBlocked: Boolean(info.noPrintWhileCharging && info.charging),
	};
}

export function usePrinterAlerts(): void {
	const connected = usePrinterStore(s => s.connected);
	const printerInfo = usePrinterStore(s => s.printerInfo);
	const waitingForSheet = usePrinterStore(s => s.waitingForSheet);
	const prevRef = useRef<AlertFlags>(EMPTY_FLAGS);

	useEffect(() => {
		if (!connected) {
			prevRef.current = EMPTY_FLAGS;
			return;
		}

		const prev = prevRef.current;
		const next = toAlertFlags(printerInfo);

		if (next.coverOpen && !prev.coverOpen) {
			toast.error("Printer cover is open", { id: "Printer cover is open" });
		}
		if (next.overheat && !prev.overheat) {
			toast.error("Print head is overheated", { id: "Print head is overheated" });
		}
		if (next.ribbonError && !prev.ribbonError) {
			toast.error("Ribbon error detected", { id: "Ribbon error detected" });
		}
		if (next.consumableError && !prev.consumableError) {
			const msg = "Consumable error: check or replace label roll";
			toast.error(msg, { id: msg });
		}
		if (next.paperOut && !prev.paperOut && !waitingForSheet) {
			toast.error("Printer is out of paper", { id: "Printer is out of paper" });
		}
		if (next.lowBattery && !prev.lowBattery && printerInfo.battery !== null) {
			const msg = printerInfo.battery < 0 ? "Printer battery error" : `Printer battery low (${printerInfo.battery}%)`;
			toast.warning(msg, { id: "printer-low-battery" });
		}
		if (next.chargingBlocked && !prev.chargingBlocked) {
			const msg = "Unplug the charger before printing on this printer";
			toast.warning(msg, { id: msg });
		}

		prevRef.current = next;
	}, [connected, printerInfo, waitingForSheet]);
}
