import type { ConnectionState } from '@/src/shared/protocol/ws';

type WebSocketListener<TMessage> = (message: TMessage) => void;
type ConnectionStateListener = (state: ConnectionState) => void;

type SocketOptions = {
  name: string;
  url: string;
  maxQueueSize?: number;
  reconnect?: {
    initialDelayMs: number;
    maxDelayMs: number;
  };
};

export abstract class BaseWebSocket<TIncoming, TOutgoing> {
  private readonly connectionListeners = new Set<ConnectionStateListener>();
  private readonly messageListeners = new Set<WebSocketListener<TIncoming>>();
  private readonly queue: TOutgoing[] = [];
  private readonly maxQueueSize: number;
  private readonly reconnectInitialDelayMs: number;
  private readonly reconnectMaxDelayMs: number;

  private socket: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private disposed = false;
  private state: ConnectionState = 'idle';

  protected constructor(private readonly options: SocketOptions) {
    this.maxQueueSize = options.maxQueueSize ?? 50;
    this.reconnectInitialDelayMs = options.reconnect?.initialDelayMs ?? 1000;
    this.reconnectMaxDelayMs = options.reconnect?.maxDelayMs ?? 15000;
  }

  get url() {
    return this.options.url;
  }

  get connectionState() {
    return this.state;
  }

  connect() {
    if (this.disposed) {
      return;
    }

    if (this.socket && this.socket.readyState <= WebSocket.OPEN) {
      return;
    }

    this.clearReconnectTimer();
    this.setState('connecting');

    const socket = new WebSocket(this.options.url);
    this.socket = socket;

    socket.addEventListener('open', () => {
      this.reconnectAttempt = 0;
      this.setState('open');
      this.flushQueue();
    });

    socket.addEventListener('message', (event) => {
      const parsed = this.parseIncoming(event.data);

      if (parsed) {
        this.messageListeners.forEach((listener) => listener(parsed));
      }
    });

    socket.addEventListener('error', () => {
      this.setState('error');
    });

    socket.addEventListener('close', () => {
      this.socket = null;
      this.setState('closed');
      this.scheduleReconnect();
    });
  }

  dispose() {
    this.disposed = true;
    this.clearReconnectTimer();

    if (this.socket) {
      const currentSocket = this.socket;
      this.socket = null;
      currentSocket.close();
    }
  }

  onMessage(listener: WebSocketListener<TIncoming>) {
    this.messageListeners.add(listener);
    return () => this.messageListeners.delete(listener);
  }

  onConnectionStateChange(listener: ConnectionStateListener) {
    this.connectionListeners.add(listener);
    listener(this.state);
    return () => this.connectionListeners.delete(listener);
  }

  send(message: TOutgoing): 'sent' | 'queued' {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
      console.info(`[Fisherman:${this.options.name}] message sent`, message);
      return 'sent';
    }

    this.queue.push(message);

    if (this.queue.length > this.maxQueueSize) {
      this.queue.shift();
    }

    this.connect();
    console.info(`[Fisherman:${this.options.name}] message queued`, {
      message,
      connectionState: this.state,
      queueLength: this.queue.length,
    });
    return 'queued';
  }

  protected abstract parseIncoming(raw: string): TIncoming | null;

  private flushQueue() {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return;
    }

    while (this.queue.length > 0) {
      const nextMessage = this.queue.shift();

      if (nextMessage) {
        this.socket.send(JSON.stringify(nextMessage));
      }
    }
  }

  private scheduleReconnect() {
    if (this.disposed || this.reconnectTimer) {
      return;
    }

    this.reconnectAttempt += 1;
    const delay = Math.min(
      this.reconnectInitialDelayMs * 2 ** (this.reconnectAttempt - 1),
      this.reconnectMaxDelayMs,
    );

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private clearReconnectTimer() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private setState(state: ConnectionState) {
    this.state = state;
    console.info(`[Fisherman:${this.options.name}] connection state`, state);
    this.connectionListeners.forEach((listener) => listener(state));
  }
}
