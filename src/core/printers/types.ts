import type { AntiCreaseLevel, MediaTrackingMode, TsplAfterPrintMode, TsplPrintMethod } from "@/core/schemas/label";

type PrinterProtocol = "p12" | "d-series" | "m110" | "m02" | "tspl" | "labelife-escpos" | "m660";

export type PrinterAlignment = "left" | "center" | "right";
export type TransportKind = "ble" | "usb";
export type QueryMode = "binary" | "tspl";

export interface RasterData {
	data: Uint8Array;
	widthBytes: number;
	heightLines: number;
}

export interface PrinterInfo {
	battery: number | null;
	paper: "ok" | "out" | null;
	firmware: string | null;
	serial: string | null;
	cover: "open" | "closed" | "unknown" | null;
	overheat: boolean | null;
	ribbonError?: boolean | null;
	charging?: boolean | null;
	noPrintWhileCharging?: boolean | null;
	supportsGrayscale?: boolean | null;
	bitmapMode?: number | null;
	autoPowerOffMinutes?: number | null;
	remainingLabels?: number | null;
	consumableId?: string | null;
	consumableError?: boolean | null;
}

export interface PrinterTransport {
	readonly kind?: TransportKind;
	connect(options?: { showAllDevices?: boolean }): Promise<boolean>;
	disconnect(): Promise<void>;
	isConnected(): boolean;
	getDeviceName(): string;
	send(data: Uint8Array): Promise<void>;
	getMaxChunkSize?(): number | null;
	getAbortError?(): string | null;
	clearAbortError?(): void;
	waitForResponse?(timeoutMs?: number): Promise<DataView | null>;
	waitForPrintComplete?(timeoutMs?: number): Promise<"complete" | "cancelled" | "timeout">;
	waitForNextSheet?(options?: {
		timeoutMs?: number;
		signal?: AbortSignal;
		pollIntervalMs?: number;
	}): Promise<"ready" | "cancelled" | "timeout">;
	delay(ms: number): Promise<void>;
	queryAll?(mode?: QueryMode): Promise<void>;
	getPrinterInfo?(): PrinterInfo;
	onDisconnect?: (() => void) | null;
	onPrinterInfo?: ((field: string, value: unknown, all: PrinterInfo) => void) | null;
}

export interface LabelPreset {
	id: string;
	label: string;
	widthMm: number;
	heightMm: number;
	shape: "rect" | "round";
	continuous: boolean;
	autoWidth: boolean;
	widthBytes?: number;
	group?: string;
}

export interface PrinterDefinition {
	id: string;
	name: string;
	group: string;
	description: string;
	protocol: PrinterProtocol;
	dpi: number;
	widthBytes: number | null;
	maxPrintWidthMm: number;
	alignment: PrinterAlignment;
	densityLevels: number;
	defaultDensity: number;
	densityLabels?: string[];
	rotated: boolean;
	supportsContinuous: boolean;
	supportsAutoWidth: boolean;
	supportsLeadMargin: boolean;
	supportsFeedControl: boolean;
	alignRasterToHead: boolean;
	queryMode?: QueryMode;
	supportedMediaTypes?: readonly Exclude<MediaTrackingMode, "auto">[];
	maxSpeed?: number;
	supportsCalibration?: boolean;
	transports: TransportKind[];
	tapeWidthsMm: number[] | null;
	defaultTapeWidthMm: number | null;
	namePatterns: string[];
	presets: LabelPreset[];
	defaultPresetId: string;
	tspl?: {
		gapMm?: number;
		bitmapMode?: "auto" | 0 | 1 | 3 | 4;
		bitmapX?: number;
		densityValues?: readonly number[];
		printEndLine?: string;
		supportsPostPrintModes?: boolean;
	};
	labelifeEscPos?: {
		headBytes: number;
		useMiniLzo?: boolean;
	};
	tape?: {
		cutPadMm?: number;
		flip180?: boolean;
		densityValues?: readonly number[];
		perCopyFeedLines?: number;
		endFeedLines?: number;
		endFeedRepeats?: number;
		cutBetweenCopies?: boolean;
		useP12CalibrationStrip?: boolean;
		supportsCutterModes?: boolean;
	};
	dSeries?: {
		headBytes: number;
		continuousFeedLines: number;
		continuousPadMm?: number;
		feedOnceAtEnd?: boolean;
		usbPageFooter?: boolean;
	};
	mSeries?: {
		headBytes: number;
		densityValues?: readonly number[];
		useLeftOffset?: boolean;
		useHardwareCopies?: boolean;
		useMiniLzo?: boolean;
		sendCompressionOffBeforeInit?: boolean;
		continuousFeedLines?: number;
		usbContinuousFeedLines?: number;
		e600Footer?: boolean;
	};
	pocket?: {
		feedCount: number;
		useMiniLzo?: boolean;
		sheetMediaType?: number;
		sendPaperSize?: boolean;
		sendRollSheetMode?: boolean;
		sheetBottomPadMm?: number;
		sheetHeightDots?: { a4: number; letter?: number };
		rotateA5?: boolean;
		supportsAntiCrease?: boolean;
		supportsSensorToggle?: boolean;
	};
}

export interface PrintJobOptions {
	density: number; // 1..definition.densityLevels
	copies?: number;
	feedAfterPrint: boolean;
	leadMarginMm: number;
	trailMarginMm: number;
	continuous: boolean;
	mediaTracking?: MediaTrackingMode;
	printSpeed?: number;
	offsetXMm?: number;
	offsetYMm?: number;
	feedOffsetMm?: number;
	autoCut?: boolean;
	halfCut?: boolean;
	chainPrint?: boolean;
	tsplAfterPrint?: TsplAfterPrintMode;
	tsplPrintMethod?: TsplPrintMethod;
	antiCrease?: AntiCreaseLevel;
	paperSensorEnabled?: boolean;
	labelWidthMm?: number;
	labelHeightMm?: number;
	labelShape?: "rect" | "round";
	transportKind?: TransportKind;
	signal?: AbortSignal;
	onProgress?: (percent: number) => void;
	onWaitingForSheet?: (nextCopy: number, totalCopies: number) => void;
}

export interface PrinterDriver {
	definition: PrinterDefinition;
	handlesCopies?: boolean;
	print(transport: PrinterTransport, raster: RasterData, options: PrintJobOptions): Promise<void>;
	printDensityTest?(
		transport: PrinterTransport,
		onProgress?: (percent: number) => void,
		transportKind?: TransportKind,
	): Promise<void>;
}
