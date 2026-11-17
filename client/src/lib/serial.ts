import { parseSerialLine } from "@fitcheck/shared";

interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  getInfo(): { usbVendorId?: number; usbProductId?: number };
}

interface SerialLike {
  requestPort(options?: { filters?: { usbVendorId?: number }[] }): Promise<SerialPortLike>;
  getPorts(): Promise<SerialPortLike[]>;
  addEventListener(type: "disconnect", listener: (event: Event & { target: unknown }) => void): void;
  removeEventListener(type: "disconnect", listener: (event: Event & { target: unknown }) => void): void;
}

function serial(): SerialLike | null {
  return (navigator as Navigator & { serial?: SerialLike }).serial ?? null;
}

export function isSerialSupported(): boolean {
  return serial() !== null;
}

export interface SensorHandlers {
  onReading: (distanceCm: number | null, at: number) => void;
  onDisconnect: (reason: string) => void;
}

export const BAUD_RATE = 9600;

const activeConnections = new Map<SerialPortLike, SensorConnection>();

export class SensorConnection {
  private port: SerialPortLike | null = null;
  private reader: ReadableStreamDefaultReader<string> | null = null;
  private closing = false;
  private watchdog: number | null = null;
  private lastDataAt = 0;
  private loopDone: Promise<void> = Promise.resolve();
  private disconnectListener = (event: Event & { target: unknown }) => {
    if (event.target === this.port) this.fail("The sensor was unplugged.");
  };

  constructor(private handlers: SensorHandlers) {}

  async connect(reuseGranted = false): Promise<void> {
    const api = serial();
    if (!api) throw new Error("Your browser can't talk to USB sensors. Use Chrome or Edge on a computer.");
    let port: SerialPortLike | undefined;
    if (reuseGranted) {
      const ports = await api.getPorts();
      port = ports[0];
      if (!port) throw new Error("No previously connected sensor found.");
    } else {
      port = await api.requestPort();
    }
    const previous = activeConnections.get(port);
    if (previous && previous !== this) await previous.disconnect();
    try {
      await port.open({ baudRate: BAUD_RATE });
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "InvalidStateError")) throw err;
      try {
        await port.close();
      } catch {
        throw new Error("The sensor is still in use. Unplug it, plug it back in and try again.");
      }
      await port.open({ baudRate: BAUD_RATE });
    }
    this.port = port;
    activeConnections.set(port, this);
    this.closing = false;
    api.addEventListener("disconnect", this.disconnectListener);
    this.lastDataAt = Date.now();
    this.watchdog = window.setInterval(() => {
      if (Date.now() - this.lastDataAt > 5000) this.fail("The sensor stopped sending data.");
    }, 1000);
    this.loopDone = this.readLoop();
  }

  private async readLoop(): Promise<void> {
    if (!this.port?.readable) return;
    const decoder = new TextDecoderStream();
    const pipe = this.port.readable.pipeTo(decoder.writable as WritableStream<Uint8Array>).catch(() => undefined);
    const reader = decoder.readable.getReader();
    this.reader = reader;
    let buffer = "";
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        let index: number;
        while ((index = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, index);
          buffer = buffer.slice(index + 1);
          if (!line.trim()) continue;
          this.lastDataAt = Date.now();
          this.handlers.onReading(parseSerialLine(line), this.lastDataAt);
        }
        if (buffer.length > 1024) buffer = "";
      }
    } catch {
      undefined;
    } finally {
      reader.releaseLock();
      await pipe;
    }
    if (!this.closing) this.fail("Lost connection to the sensor.");
  }

  private fail(reason: string): void {
    if (this.closing) return;
    void this.disconnect().then(() => this.handlers.onDisconnect(reason));
  }

  async disconnect(): Promise<void> {
    this.closing = true;
    if (this.watchdog !== null) window.clearInterval(this.watchdog);
    this.watchdog = null;
    serial()?.removeEventListener("disconnect", this.disconnectListener);
    try {
      await this.reader?.cancel();
    } catch {
      undefined;
    }
    await this.loopDone;
    try {
      await this.port?.close();
    } catch {
      undefined;
    }
    if (this.port && activeConnections.get(this.port) === this) activeConnections.delete(this.port);
    this.reader = null;
    this.port = null;
    this.loopDone = Promise.resolve();
  }
}
