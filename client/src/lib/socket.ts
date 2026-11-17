import type { ClientSocketMessage, ServerSocketMessage } from "@fitcheck/shared";

type Listener = (message: ServerSocketMessage) => void;

export class RealtimeSocket {
  private ws: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private statusListeners = new Set<(open: boolean) => void>();
  private retry = 0;
  private timer: number | null = null;
  private pingTimer: number | null = null;
  private stopped = false;

  constructor(private token: string) {}

  connect(): void {
    this.stopped = false;
    const protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${protocol}//${location.host}/ws?token=${encodeURIComponent(this.token)}`);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.statusListeners.forEach((l) => l(true));
      this.pingTimer = window.setInterval(() => this.send({ type: "ping" }), 25000);
    };
    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data) as ServerSocketMessage;
        this.listeners.forEach((l) => l(message));
      } catch {
        return;
      }
    };
    ws.onclose = (event) => {
      if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
      this.statusListeners.forEach((l) => l(false));
      if (this.stopped || event.code === 4401) return;
      const delay = Math.min(30000, 1000 * 2 ** this.retry++);
      this.timer = window.setTimeout(() => this.connect(), delay);
    };
  }

  send(message: ClientSocketMessage): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(message));
    return true;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onStatus(listener: (open: boolean) => void): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  get isOpen(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  close(): void {
    this.stopped = true;
    if (this.timer !== null) window.clearTimeout(this.timer);
    if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
    this.ws?.close();
    this.ws = null;
  }
}
