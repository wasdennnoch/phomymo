import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrinterTransport, TransportKind } from '@/core/printers/types';
import { UsbTransport } from '@/core/printers/usbTransport';
import { getPrinterDriver } from '@/core/printers/registry';
import { useDesignStore, getDefaultLabelSize } from '../useDesignStore';
import {
  DEFAULT_PRINT_SETTINGS,
  isLabelSizeCompatibleWithPrinter,
  setPrinterTransport,
  usePrinterStore,
} from '../usePrinterStore';

function createFakeTransport(
  deviceName: string,
  kind: TransportKind = 'ble'
): { transport: PrinterTransport; sent: Uint8Array[] } {
  const sent: Uint8Array[] = [];
  let connected = false;
  const transport: PrinterTransport = {
    kind,
    onDisconnect: null,
    onPrinterInfo: null,
    async connect() {
      connected = true;
      return true;
    },
    async disconnect() {
      connected = false;
    },
    isConnected: () => connected,
    getDeviceName: () => deviceName,
    async send(data) {
      sent.push(new Uint8Array(data));
    },
    async delay() {},
  };
  return { transport, sent };
}

describe('usePrinterStore & UsbTransport', () => {
  beforeEach(() => {
    setPrinterTransport(null);
    usePrinterStore.setState({
      settings: { ...DEFAULT_PRINT_SETTINGS },
      connected: false,
      connecting: false,
      printing: false,
      printProgress: 0,
      deviceName: '',
      transportKind: null,
      detectedPrinterId: null,
      lastError: null,
    });
    useDesignStore.setState({
      elements: [],
      labelSize: getDefaultLabelSize(),
      currentDesignName: 'Untitled Label',
    });
  });

  afterEach(() => {
    setPrinterTransport(null);
    vi.restoreAllMocks();
  });

  it('auto-detects printer model on connect, adjusts density scale, and replaces incompatible continuous label', async () => {
    const { transport } = createFakeTransport('M110S-8812', 'ble');
    setPrinterTransport(transport);

    const ok = await usePrinterStore.getState().connect();
    expect(ok).toBe(true);

    const printerState = usePrinterStore.getState();
    expect(printerState.connected).toBe(true);
    expect(printerState.deviceName).toBe('M110S-8812');
    expect(printerState.detectedPrinterId).toBe('m110s');
    expect(printerState.settings.printerId).toBe('m110s');
    // Switched from 4-level P12 scale to 8-level M110S scale -> uses M110S default density (6)
    expect(printerState.settings.density).toBe(getPrinterDriver('m110s').definition.defaultDensity);

    // P12 continuous autoWidth label is incompatible with M110S -> switched to M110S default 40x30
    const labelSize = useDesignStore.getState().labelSize;
    expect(labelSize.autoWidth).toBe(false);
    expect(labelSize.presetId).toBe('40x30');
    expect(labelSize.widthMm).toBe(40);
    expect(labelSize.heightMm).toBe(30);
  });

  it('does not switch printer when autoDetectPrinter is disabled', async () => {
    usePrinterStore.getState().updateSettings({ autoDetectPrinter: false });
    const { transport } = createFakeTransport('M220-001', 'ble');
    setPrinterTransport(transport);

    await usePrinterStore.getState().connect();

    const state = usePrinterStore.getState();
    expect(state.detectedPrinterId).toBe('m220');
    expect(state.settings.printerId).toBe('p12');
    expect(useDesignStore.getState().labelSize.autoWidth).toBe(true);
  });

  it('checks label size compatibility against autoWidth and maxPrintWidthMm', () => {
    const m110 = getPrinterDriver('m110').definition;
    const p12 = getPrinterDriver('p12').definition;

    expect(
      isLabelSizeCompatibleWithPrinter(
        { mode: 'continuous', presetId: 'continuous', widthMm: 40, heightMm: 12, shape: 'rect', continuous: true, autoWidth: true },
        m110
      )
    ).toBe(false);
    expect(
      isLabelSizeCompatibleWithPrinter(
        { mode: 'custom', widthMm: 35, heightMm: 25, shape: 'rect', continuous: false, autoWidth: false },
        m110
      )
    ).toBe(true);
    expect(
      isLabelSizeCompatibleWithPrinter(
        { mode: 'custom', widthMm: 80, heightMm: 25, shape: 'rect', continuous: false, autoWidth: false },
        m110
      )
    ).toBe(false);
    expect(
      isLabelSizeCompatibleWithPrinter(
        { mode: 'custom', widthMm: 40, heightMm: 15, shape: 'rect', continuous: true, autoWidth: false },
        p12
      )
    ).toBe(false);
  });

  it('prints M110S labels aligned to 48-byte head width and TSPL labels at exact label width over USB', async () => {
    const fakeCtx = {
      fillStyle: '#ffffff',
      fillRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      scale: vi.fn(),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4).fill(255),
        width: w,
        height: h,
      }),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      fakeCtx as unknown as CanvasRenderingContext2D
    );

    // 1. M110S with a 30x20mm label should be padded/aligned to 48 bytes (head width)
    const m110Mock = createFakeTransport('M110S-1', 'ble');
    setPrinterTransport(m110Mock.transport);
    await usePrinterStore.getState().connect();
    await usePrinterStore.getState().printLabel([], {
      mode: 'preset',
      presetId: '30x20',
      widthMm: 30,
      heightMm: 20,
      shape: 'rect',
      continuous: false,
      autoWidth: false,
    });
    const rasterHeader = m110Mock.sent.find(
      (p) => p.length === 8 && p[0] === 0x1d && p[1] === 0x76 && p[2] === 0x30
    );
    expect(rasterHeader?.[4]).toBe(48);

    // 2. PM-241 over USB with a 50x25mm label should send SIZE 50 mm,25 mm and BITMAP width=50 (not 102)
    const usbMock = createFakeTransport('PM-241-BT', 'usb');
    setPrinterTransport(usbMock.transport);
    await usePrinterStore.getState().connect({ transport: 'usb' });
    expect(usePrinterStore.getState().settings.printerId).toBe('pm241');
    expect(usePrinterStore.getState().transportKind).toBe('usb');

    await usePrinterStore.getState().printLabel([], {
      mode: 'preset',
      presetId: '50x25',
      widthMm: 50,
      heightMm: 25,
      shape: 'rect',
      continuous: false,
      autoWidth: false,
    });
    const textCommands = usbMock.sent.map((p) => new TextDecoder().decode(p));
    expect(textCommands).toContain('SIZE 50 mm, 25 mm\r\n');
    expect(textCommands).toContain('BITMAP 0,0,50,200,0,');
  });

  it('connects, chunks 512-byte bulk OUT transfers, and handles disconnect on UsbTransport', async () => {
    const transferOut = vi.fn().mockResolvedValue({ status: 'ok' });
    const fakeDevice = {
      vendorId: 0x2e3c,
      productId: 0x5750,
      productName: '',
      opened: false,
      configuration: {
        configurationValue: 1,
        interfaces: [
          {
            interfaceNumber: 0,
            alternates: [
              {
                endpoints: [
                  { endpointNumber: 1, direction: 'in' as const, type: 'bulk' as const },
                  { endpointNumber: 2, direction: 'out' as const, type: 'bulk' as const },
                ],
              },
            ],
          },
        ],
      },
      open: vi.fn(async () => {
        fakeDevice.opened = true;
      }),
      close: vi.fn(async () => {
        fakeDevice.opened = false;
      }),
      selectConfiguration: vi.fn(async () => {}),
      claimInterface: vi.fn(async () => {}),
      releaseInterface: vi.fn(async () => {}),
      transferOut,
    };

    const usbTarget = new EventTarget();
    const fakeUsb = Object.assign(usbTarget, {
      requestDevice: vi.fn(async () => fakeDevice),
      getDevices: vi.fn(async () => [fakeDevice]),
    });

    const prevUsb = (navigator as unknown as { usb?: unknown }).usb;
    Object.defineProperty(navigator, 'usb', {
      value: fakeUsb,
      configurable: true,
      writable: true,
    });

    try {
      expect(UsbTransport.isAvailable()).toBe(true);
      const transport = new UsbTransport();
      const onDisconnect = vi.fn();
      transport.onDisconnect = onDisconnect;

      expect(await transport.connect()).toBe(true);
      expect(transport.isConnected()).toBe(true);
      expect(transport.getDeviceName()).toBe('Phomemo PM-241');

      await transport.send(new Uint8Array(1200));
      expect(transferOut).toHaveBeenCalledTimes(3); // 512 + 512 + 176
      expect(transferOut).toHaveBeenNthCalledWith(1, 2, expect.any(ArrayBuffer));

      const disconnectEvent = new Event('disconnect') as Event & { device?: unknown };
      disconnectEvent.device = fakeDevice;
      usbTarget.dispatchEvent(disconnectEvent);
      expect(onDisconnect).toHaveBeenCalledTimes(1);
      expect(transport.isConnected()).toBe(false);
    } finally {
      Object.defineProperty(navigator, 'usb', {
        value: prevUsb,
        configurable: true,
        writable: true,
      });
    }
  });

  it('waits for M110 print completion and blocks overlapping print jobs', async () => {
    const waitForPrintComplete = vi.fn(async () => 'complete' as const);
    const { transport } = createFakeTransport('M110-1234', 'ble');
    transport.waitForPrintComplete = waitForPrintComplete;
    setPrinterTransport(transport);
    await usePrinterStore.getState().connect();

    const fakeCtx = {
      fillStyle: '#ffffff',
      fillRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      scale: vi.fn(),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4).fill(255),
        width: w,
        height: h,
      }),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      fakeCtx as unknown as CanvasRenderingContext2D
    );

    const size = useDesignStore.getState().labelSize;
    await usePrinterStore.getState().printLabel([], size);
    expect(waitForPrintComplete).toHaveBeenCalledTimes(1);

    // Simulate active print lock
    usePrinterStore.setState({ printing: true });
    await expect(usePrinterStore.getState().printLabel([], size)).rejects.toThrow(
      /already in progress/i
    );
    await expect(usePrinterStore.getState().printDensityTest()).rejects.toThrow(
      /already in progress/i
    );
  });

  it('uses per-preset widthBytes when printing multi-width M04S paper rolls', async () => {
    const fakeCtx = {
      fillStyle: '#ffffff',
      fillRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      scale: vi.fn(),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4).fill(255),
        width: w,
        height: h,
      }),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      fakeCtx as unknown as CanvasRenderingContext2D
    );

    const mock = createFakeTransport('M04S-1111', 'ble');
    setPrinterTransport(mock.transport);
    await usePrinterStore.getState().connect();
    expect(usePrinterStore.getState().settings.printerId).toBe('m04s');

    // Printing with 110x60 preset must align raster to preset widthBytes = 154 (not default 75)
    await usePrinterStore.getState().printLabel([], {
      mode: 'preset',
      presetId: '110x60',
      widthMm: 110,
      heightMm: 60,
      shape: 'rect',
      continuous: true,
      autoWidth: false,
    });
    const rasterHeader = mock.sent.find(
      (p) => p.length === 8 && p[0] === 0x1d && p[1] === 0x76 && p[2] === 0x30
    );
    expect(rasterHeader?.[4]).toBe(154);
  });
});
