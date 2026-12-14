import type { PrinterInfo, PrinterTransport } from './types';

const BLE_CONFIG = {
  SERVICE_UUID: 0xff00,
  WRITE_CHAR_UUID: 0xff02,
  NOTIFY_CHAR_UUID: 0xff03,
  ALT_SERVICE_UUIDS: [
    0xff00,
    0xffe0,
    0xae30,
    '49535343-fe7d-4ae5-8fa9-9fafd205e455',
    '0000ff00-0000-1000-8000-00805f9b34fb',
  ] as Array<number | string>,
  MAX_RETRIES: 1,
  INITIAL_RETRY_DELAY_MS: 300,
};

const QUERY_COMMANDS: Record<string, number[]> = {
  battery: [0x1f, 0x11, 0x08],
  firmware: [0x1f, 0x11, 0x07],
  serial: [0x1f, 0x11, 0x09],
  paper: [0x1f, 0x11, 0x11],
  cover: [0x1f, 0x11, 0x12],
};

// Minimal Web Bluetooth typings so we don't depend on ambient global types
interface WebBleCharacteristic extends EventTarget {
  value?: DataView;
  properties: { write: boolean; writeWithoutResponse: boolean };
  writeValue(value: BufferSource): Promise<void>;
  writeValueWithoutResponse(value: BufferSource): Promise<void>;
  startNotifications(): Promise<WebBleCharacteristic>;
  stopNotifications(): Promise<WebBleCharacteristic>;
}

interface WebBleService {
  getCharacteristic(uuid: number | string): Promise<WebBleCharacteristic>;
}

interface WebBleGatt {
  connected: boolean;
  connect(): Promise<{ getPrimaryService(uuid: number | string): Promise<WebBleService> }>;
  disconnect(): void;
}

interface WebBleDevice extends EventTarget {
  name?: string;
  gatt?: WebBleGatt;
  watchAdvertisements?(options?: { signal?: AbortSignal }): Promise<void>;
  _hasDisconnectHandler?: boolean;
  _skipNotifications?: boolean;
}

interface WebBluetoothApi {
  requestDevice(options: Record<string, unknown>): Promise<WebBleDevice>;
}

function getBluetooth(): WebBluetoothApi | null {
  if (typeof navigator === 'undefined') return null;
  return ((navigator as unknown as { bluetooth?: WebBluetoothApi }).bluetooth) ?? null;
}

function createEmptyInfo(): PrinterInfo {
  return { battery: null, paper: null, firmware: null, serial: null, cover: null };
}

export class BleTransport implements PrinterTransport {
  readonly kind = 'ble' as const;

  private device: WebBleDevice | null = null;
  private writeChar: WebBleCharacteristic | null = null;
  private notifyChar: WebBleCharacteristic | null = null;
  private notificationHandler: ((e: Event) => void) | null = null;
  private connected = false;
  private useWriteWithResponse = false;
  private printerInfo: PrinterInfo = createEmptyInfo();

  onDisconnect: (() => void) | null = null;
  onPrinterInfo: ((field: string, value: unknown, all: PrinterInfo) => void) | null = null;

  static isAvailable(): boolean {
    return getBluetooth() !== null;
  }

  async connect(options: { showAllDevices?: boolean } = {}): Promise<boolean> {
    const bluetooth = getBluetooth();
    if (!bluetooth) {
      throw new Error('Web Bluetooth is not supported in this browser. Use Chrome, Edge, or Chromium.');
    }
    if (this.isConnected()) return true;

    if (this.device) {
      try {
        await this.retry(() => this.connectGatt());
        return true;
      } catch {
        this.device = null;
      }
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      const optionalServices = BLE_CONFIG.ALT_SERVICE_UUIDS;
      if (options.showAllDevices) {
        this.device = await bluetooth.requestDevice({ acceptAllDevices: true, optionalServices });
      } else {
        try {
          this.device = await bluetooth.requestDevice({
            filters: [
              { namePrefix: 'P' },
              { namePrefix: 'A' },
              { namePrefix: 'D' },
              { namePrefix: 'M' },
              { namePrefix: 'Q' },
              { namePrefix: 'T' },
              { namePrefix: 'Phomemo' },
            ],
            optionalServices,
          });
        } catch {
          this.device = await bluetooth.requestDevice({ acceptAllDevices: true, optionalServices });
        }
      }

      await this.waitForDeviceReady();

      try {
        await this.retry(() => this.connectGatt());
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (message.includes('Unsupported')) {
          this.device = null;
          await this.delay(500);
          continue;
        }
        throw err;
      }
    }

    throw new Error('Failed to connect to printer after multiple attempts.');
  }

  private async waitForDeviceReady(timeoutMs = 5000): Promise<void> {
    const device = this.device;
    if (!device?.watchAdvertisements) {
      await this.delay(1500);
      return;
    }

    await new Promise<void>((resolve) => {
      const controller = new AbortController();
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        controller.abort();
        resolve();
      };
      const timer = setTimeout(finish, timeoutMs);
      device.addEventListener('advertisementreceived', finish, { once: true });
      device.watchAdvertisements!({ signal: controller.signal }).catch(finish);
    });
  }

  private async connectGatt(): Promise<void> {
    if (!this.device?.gatt) throw new Error('Bluetooth GATT unavailable');

    if (!this.device._hasDisconnectHandler) {
      this.device.addEventListener('gattserverdisconnected', () => {
        // Ignore stale disconnect events fired after a reconnect has already succeeded.
        if (this.device?.gatt?.connected) return;
        this.connected = false;
        this.writeChar = null;
        if (this.notifyChar && this.notificationHandler) {
          this.notifyChar.removeEventListener('characteristicvaluechanged', this.notificationHandler);
        }
        this.notifyChar = null;
        this.notificationHandler = null;
        this.printerInfo = createEmptyInfo();
        this.onDisconnect?.();
      });
      this.device._hasDisconnectHandler = true;
    }

    this.connected = false;
    this.writeChar = null;
    this.notifyChar = null;

    const server = await this.device.gatt.connect();
    await this.delay(100);

    let service: WebBleService | null = null;
    let lastErr: unknown = null;
    for (const uuid of BLE_CONFIG.ALT_SERVICE_UUIDS) {
      try {
        service = await server.getPrimaryService(uuid);
        break;
      } catch (e) {
        lastErr = e;
      }
    }
    if (!service) {
      throw new Error(
        `No compatible Bluetooth printer service found${lastErr instanceof Error ? `: ${lastErr.message}` : ''}`
      );
    }

    this.writeChar = await service.getCharacteristic(BLE_CONFIG.WRITE_CHAR_UUID);
    this.useWriteWithResponse = !this.writeChar.properties.writeWithoutResponse && this.writeChar.properties.write;

    if (!this.device._skipNotifications) {
      try {
        this.notifyChar = await service.getCharacteristic(BLE_CONFIG.NOTIFY_CHAR_UUID);
        await this.notifyChar.startNotifications();
        this.notificationHandler = (event) => this.handleNotification(event);
        this.notifyChar.addEventListener('characteristicvaluechanged', this.notificationHandler);
      } catch {
        this.notifyChar = null;
        // On Windows, enabling notifications on unbonded printers (e.g. D30) can drop GATT.
        // Reconnect once without notifications so printing still works.
        await this.delay(300);
        if (this.device.gatt && !this.device.gatt.connected) {
          this.device._skipNotifications = true;
          return this.connectGatt();
        }
      }
    }

    this.connected = true;
  }

  async disconnect(): Promise<void> {
    if (this.notifyChar) {
      try {
        if (this.notificationHandler) {
          this.notifyChar.removeEventListener('characteristicvaluechanged', this.notificationHandler);
        }
        await this.notifyChar.stopNotifications();
      } catch {
        // Ignore cleanup errors
      }
    }
    if (this.device?.gatt?.connected) {
      this.device.gatt.disconnect();
    }
    this.connected = false;
    this.device = null;
    this.writeChar = null;
    this.notifyChar = null;
    this.notificationHandler = null;
    this.printerInfo = createEmptyInfo();
  }

  isConnected(): boolean {
    return this.connected && Boolean(this.device?.gatt?.connected) && this.writeChar !== null;
  }

  getDeviceName(): string {
    return this.device?.name || 'Unknown';
  }

  async send(data: Uint8Array): Promise<void> {
    if (!this.isConnected() || !this.writeChar) {
      throw new Error('Printer is not connected');
    }
    // Copy slice into a standalone ArrayBuffer so byteOffset never leaks extra bytes
    const buffer = new Uint8Array(data).buffer;
    if (this.useWriteWithResponse) {
      await this.writeChar.writeValue(buffer);
    } else {
      try {
        await this.writeChar.writeValueWithoutResponse(buffer);
      } catch {
        this.useWriteWithResponse = true;
        await this.writeChar.writeValue(buffer);
      }
    }
  }

  async waitForResponse(timeoutMs = 500): Promise<DataView | null> {
    if (!this.notifyChar) {
      await this.delay(timeoutMs);
      return null;
    }
    const notifyChar = this.notifyChar;
    return new Promise((resolve) => {
      const handler = (event: Event) => {
        clearTimeout(timer);
        notifyChar.removeEventListener('characteristicvaluechanged', handler);
        const target = event.target as WebBleCharacteristic | null;
        resolve(target?.value ?? null);
      };
      const timer = setTimeout(() => {
        notifyChar.removeEventListener('characteristicvaluechanged', handler);
        resolve(null);
      }, timeoutMs);
      notifyChar.addEventListener('characteristicvaluechanged', handler);
    });
  }

  async waitForPrintComplete(timeoutMs = 30000): Promise<'complete' | 'cancelled' | 'timeout'> {
    const notifyChar = this.notifyChar;
    if (!notifyChar) {
      await this.delay(timeoutMs);
      return 'timeout';
    }

    return new Promise((resolve) => {
      let buffer: number[] = [];
      let done = false;

      const finish = (result: 'complete' | 'cancelled' | 'timeout') => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        notifyChar.removeEventListener('characteristicvaluechanged', handler);
        resolve(result);
      };

      const timer = setTimeout(() => finish('timeout'), timeoutMs);

      const handler = (event: Event) => {
        const target = event.target as WebBleCharacteristic | null;
        if (!target?.value) return;
        buffer.push(...new Uint8Array(target.value.buffer));

        for (let i = 0; i + 2 < buffer.length; i++) {
          if (buffer[i] === 0x1a && buffer[i + 1] === 0x0f && buffer[i + 2] === 0x0c) {
            finish('complete');
            return;
          }
          if (buffer[i] === 0x1a && buffer[i + 1] === 0x0b && buffer[i + 2] === 0xb8) {
            finish('cancelled');
            return;
          }
        }

        if (buffer.length > 64) {
          buffer = buffer.slice(-64);
        }
      };

      notifyChar.addEventListener('characteristicvaluechanged', handler);
    });
  }

  delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async queryAll(): Promise<void> {
    if (!this.isConnected() || !this.notifyChar) return;
    for (const key of ['battery', 'paper', 'firmware', 'serial']) {
      try {
        await this.send(new Uint8Array(QUERY_COMMANDS[key]));
        await this.delay(100);
      } catch {
        // Ignore unsupported queries
      }
    }
  }

  getPrinterInfo(): PrinterInfo {
    return { ...this.printerInfo };
  }

  private async retry<T>(fn: () => Promise<T>): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= BLE_CONFIG.MAX_RETRIES; attempt++) {
      try {
        return await fn();
      } catch (err) {
        lastError = err;
        if (attempt < BLE_CONFIG.MAX_RETRIES) {
          await this.delay(BLE_CONFIG.INITIAL_RETRY_DELAY_MS * 2 ** attempt);
        }
      }
    }
    throw lastError;
  }

  private handleNotification(event: Event): void {
    const target = event.target as WebBleCharacteristic | null;
    if (!target?.value) return;
    const data = new Uint8Array(target.value.buffer);
    if (data.length < 3 || data[0] !== 0x1a) return;

    const type = data[1];
    let field: string | null = null;
    let value: unknown = null;

    switch (type) {
      case 0x04: {
        const b = data[2];
        value = b === 0xa4 ? 0 : b === 0xa3 ? 3 : b === 0xa2 ? 5 : b === 0xa1 ? 10 : b;
        this.printerInfo.battery = value as number;
        field = 'battery';
        break;
      }
      case 0x05: {
        value = data[2] === 0x98 ? 'open' : data[2] === 0x99 ? 'closed' : 'unknown';
        this.printerInfo.cover = value as PrinterInfo['cover'];
        field = 'cover';
        break;
      }
      case 0x06: {
        value = data[2] === 0x88 ? 'out' : 'ok';
        this.printerInfo.paper = value as PrinterInfo['paper'];
        field = 'paper';
        break;
      }
      case 0x07: {
        value = Array.from(data.slice(2)).join('.');
        this.printerInfo.firmware = value as string;
        field = 'firmware';
        break;
      }
      case 0x08: {
        value = String.fromCharCode(...data.slice(2));
        this.printerInfo.serial = value as string;
        field = 'serial';
        break;
      }
      default:
        return;
    }

    if (field) {
      this.onPrinterInfo?.(field, value, this.getPrinterInfo());
    }
  }
}
