import type { PrinterTransport } from './types';

export const USB_DEVICE_FILTERS = [
  { vendorId: 0x0483, productId: 0x5740 },
  { vendorId: 0x0483 },
  { vendorId: 0x2e3c, productId: 0x5750 },
  { vendorId: 0x2e3c },
] as const;

const USB_CHUNK_SIZE = 512;

// Minimal WebUSB typings so we don't depend on ambient global types
interface WebUsbEndpoint {
  endpointNumber: number;
  direction: 'in' | 'out';
  type: 'bulk' | 'interrupt' | 'isochronous';
}

interface WebUsbAlternate {
  endpoints: WebUsbEndpoint[];
}

interface WebUsbInterface {
  interfaceNumber: number;
  alternates: WebUsbAlternate[];
}

interface WebUsbConfiguration {
  configurationValue: number;
  interfaces: WebUsbInterface[];
}

interface WebUsbDevice {
  vendorId: number;
  productId: number;
  productName?: string;
  opened: boolean;
  configuration: WebUsbConfiguration | null;
  open(): Promise<void>;
  close(): Promise<void>;
  selectConfiguration(configurationValue: number): Promise<void>;
  claimInterface(interfaceNumber: number): Promise<void>;
  releaseInterface(interfaceNumber: number): Promise<void>;
  transferOut(endpointNumber: number, data: BufferSource): Promise<{ status: string }>;
}

interface WebUsbDisconnectEvent extends Event {
  device?: WebUsbDevice;
}

interface WebUsbApi extends EventTarget {
  requestDevice(options: { filters: ReadonlyArray<{ vendorId?: number; productId?: number }> }): Promise<WebUsbDevice>;
  getDevices(): Promise<WebUsbDevice[]>;
}

function getUsb(): WebUsbApi | null {
  if (typeof navigator === 'undefined') return null;
  return ((navigator as unknown as { usb?: WebUsbApi }).usb) ?? null;
}

function findBulkOutEndpoint(
  config: WebUsbConfiguration
): { interfaceNumber: number; endpointNumber: number } | null {
  let fallback: { interfaceNumber: number; endpointNumber: number } | null = null;
  for (const iface of config.interfaces) {
    for (const alt of iface.alternates) {
      for (const ep of alt.endpoints) {
        if (ep.direction === 'out' && ep.type === 'bulk') {
          return { interfaceNumber: iface.interfaceNumber, endpointNumber: ep.endpointNumber };
        }
        if (ep.direction === 'out' && !fallback) {
          fallback = { interfaceNumber: iface.interfaceNumber, endpointNumber: ep.endpointNumber };
        }
      }
    }
  }
  return fallback;
}

export class UsbTransport implements PrinterTransport {
  readonly kind = 'usb' as const;

  private device: WebUsbDevice | null = null;
  private interfaceNumber: number | null = null;
  private endpointOut: number | null = null;
  private connected = false;
  private disconnectListener: ((e: Event) => void) | null = null;

  onDisconnect: (() => void) | null = null;

  static isAvailable(): boolean {
    return getUsb() !== null;
  }

  async connect(): Promise<boolean> {
    const usb = getUsb();
    if (!usb) {
      throw new Error("USB printing isn't supported in this browser. Use Chrome, Edge, or Chromium.");
    }
    if (this.isConnected()) return true;
    if (await this.tryReconnect()) return true;

    const device = await usb.requestDevice({ filters: USB_DEVICE_FILTERS });
    await this.openDevice(usb, device);
    return true;
  }

  async tryReconnect(): Promise<boolean> {
    const usb = getUsb();
    if (!usb) return false;
    if (this.isConnected()) return true;

    const devices = await usb.getDevices();
    if (devices.length === 0) return false;

    try {
      await this.openDevice(usb, devices[0]);
      return true;
    } catch {
      return false;
    }
  }

  private async openDevice(usb: WebUsbApi, device: WebUsbDevice): Promise<void> {
    if (!device.opened) {
      await device.open();
    }
    if (!device.configuration) {
      await device.selectConfiguration(1);
    }
    if (!device.configuration) {
      throw new Error('USB device has no active configuration');
    }

    const endpoint = findBulkOutEndpoint(device.configuration);
    if (!endpoint) {
      throw new Error('No writable USB bulk OUT endpoint found on this printer');
    }

    await device.claimInterface(endpoint.interfaceNumber);

    this.detachDisconnectListener(usb);
    this.disconnectListener = (event: Event) => {
      const usbEvent = event as WebUsbDisconnectEvent;
      if (usbEvent.device === this.device) {
        this.resetState();
        this.detachDisconnectListener(usb);
        this.onDisconnect?.();
      }
    };
    usb.addEventListener('disconnect', this.disconnectListener);

    this.device = device;
    this.interfaceNumber = endpoint.interfaceNumber;
    this.endpointOut = endpoint.endpointNumber;
    this.connected = true;
  }

  private detachDisconnectListener(usb: WebUsbApi | null): void {
    if (usb && this.disconnectListener) {
      usb.removeEventListener('disconnect', this.disconnectListener);
      this.disconnectListener = null;
    }
  }

  private resetState(): void {
    this.connected = false;
    this.device = null;
    this.interfaceNumber = null;
    this.endpointOut = null;
  }

  async disconnect(): Promise<void> {
    const device = this.device;
    const iface = this.interfaceNumber;
    this.detachDisconnectListener(getUsb());
    this.resetState();

    if (device) {
      try {
        if (iface !== null && device.opened) {
          await device.releaseInterface(iface);
        }
        if (device.opened) {
          await device.close();
        }
      } catch {
        // Ignore cleanup errors if device was already unplugged
      }
    }
  }

  isConnected(): boolean {
    return this.connected && Boolean(this.device?.opened) && this.endpointOut !== null;
  }

  getDeviceName(): string {
    if (!this.device) return 'Unknown';
    if (this.device.productName) return this.device.productName;
    if (this.device.vendorId === 0x2e3c) return 'Phomemo PM-241';
    return 'Phomemo USB Printer';
  }

  async send(data: Uint8Array): Promise<void> {
    if (!this.isConnected() || !this.device || this.endpointOut === null) {
      throw new Error('USB printer is not connected');
    }
    for (let offset = 0; offset < data.length; offset += USB_CHUNK_SIZE) {
      const slice = new Uint8Array(data.subarray(offset, Math.min(offset + USB_CHUNK_SIZE, data.length)));
      const result = await this.device.transferOut(this.endpointOut, slice.buffer);
      if (result.status !== 'ok') {
        throw new Error(`USB transfer failed (${result.status})`);
      }
    }
  }

  delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
