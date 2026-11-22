export interface RasterData {
  data: Uint8Array;
  widthBytes: number;
  heightLines: number;
}

export interface PrinterInfo {
  battery: number | null;
  paper: 'ok' | 'out' | null;
  firmware: string | null;
  serial: string | null;
  cover: 'open' | 'closed' | 'unknown' | null;
}

export interface PrinterTransport {
  connect(options?: { showAllDevices?: boolean }): Promise<boolean>;
  disconnect(): Promise<void>;
  isConnected(): boolean;
  getDeviceName(): string;
  send(data: Uint8Array): Promise<void>;
  waitForResponse?(timeoutMs?: number): Promise<DataView | null>;
  delay(ms: number): Promise<void>;
  queryAll?(): Promise<void>;
  getPrinterInfo?(): PrinterInfo;
  onDisconnect?: (() => void) | null;
  onPrinterInfo?: ((field: string, value: unknown, all: PrinterInfo) => void) | null;
}

export interface LabelPreset {
  id: string;
  label: string;
  widthMm: number;
  heightMm: number;
  shape: 'rect' | 'round';
  continuous: boolean;
  autoWidth: boolean;
}

export interface PrinterDefinition {
  id: string;
  name: string;
  group: string;
  description: string;
  dpi: number;
  maxPrintWidthMm: number;
  densityLevels: number;
  defaultDensity: number;
  densityLabels?: string[];
  rotated: boolean;
  supportsContinuous: boolean;
  tapeWidthsMm: number[] | null;
  defaultTapeWidthMm: number | null;
  namePatterns: string[];
  presets: LabelPreset[];
  defaultPresetId: string;
}

export interface PrintJobOptions {
  density: number; // 1..definition.densityLevels
  feedAfterPrint: boolean;
  leadMarginMm: number;
  trailMarginMm: number;
  continuous: boolean;
  onProgress?: (percent: number) => void;
}

export interface PrinterDriver {
  definition: PrinterDefinition;
  print(transport: PrinterTransport, raster: RasterData, options: PrintJobOptions): Promise<void>;
  printDensityTest?(
    transport: PrinterTransport,
    onProgress?: (percent: number) => void
  ): Promise<void>;
}
