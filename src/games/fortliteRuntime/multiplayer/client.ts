import type {
  ClientMessage,
  ServerMessage,
  LobbyPlayer,
  WorldSnapshotMessage,
  MatchStartingMessage,
  ShotBroadcastMessage,
  DamageEventMessage,
  EliminationEventMessage,
  BuildEventMessage,
  LootEventMessage,
  MatchEndedMessage
} from './protocol';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export interface NetworkClientCallbacks {
  onStatusChange?: (status: ConnectionStatus) => void;
  onLobbyUpdate?: (players: LobbyPlayer[], countdown: number | null) => void;
  onMatchStarting?: (data: MatchStartingMessage) => void;
  onWorldSnapshot?: (data: WorldSnapshotMessage) => void;
  onShotEvent?: (data: ShotBroadcastMessage) => void;
  onDamageEvent?: (data: DamageEventMessage) => void;
  onEliminationEvent?: (data: EliminationEventMessage) => void;
  onBuildEvent?: (data: BuildEventMessage) => void;
  onLootEvent?: (data: LootEventMessage) => void;
  onMatchEnded?: (data: MatchEndedMessage) => void;
  onPingUpdate?: (pingMs: number) => void;
  onError?: (code: string, message: string) => void;
}

export function getDefaultServerUrl(): string {
  const override = import.meta.env.VITE_FORTLITE_SERVER_URL;
  if (override) return override;
  if (typeof window !== 'undefined') {
    const isHttps = window.location.protocol === 'https:';
    const proto = isHttps ? 'wss:' : 'ws:';
    const host = window.location.hostname;
    // Default to port 8080 when testing locally
    if (host === 'localhost' || host === '127.0.0.1') {
      return `${proto}//${host}:8080`;
    }
    if (host === 'chudgames.vercel.app') {
      return 'wss://chudgames-fortlite.dillonnagar.workers.dev';
    }
    return `${proto}//${window.location.host}`;
  }

  return 'ws://localhost:8080';
}

export class FortLiteNetworkClient {
  private ws: WebSocket | null = null;
  private serverUrl: string;
  private callbacks: NetworkClientCallbacks;

  private status: ConnectionStatus = 'disconnected';
  private pingInterval: ReturnType<typeof setInterval> | null = null;
  private reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
  private handshakeTimeout: ReturnType<typeof setTimeout> | null = null;
  private playerName = '';
  private retryCount = 0;
  private matchStarted = false;
  private pingMs = 0;

  roomCode: string | null = null;
  playerId: string | null = null;
  reconnectToken: string | null = null;
  isHost = false;

  constructor(callbacks: NetworkClientCallbacks, serverUrl = getDefaultServerUrl()) {
    this.callbacks = callbacks;
    this.serverUrl = serverUrl;
  }

  setCallbacks(callbacks: Partial<NetworkClientCallbacks>): void {
    this.callbacks = { ...this.callbacks, ...callbacks };
  }

  private connect(request: Extract<ClientMessage, { type: 'create_room' | 'join_room' }>): void {
    this.playerName = request.playerName;
    this.setStatus(this.reconnectToken ? 'reconnecting' : 'connecting');
    try {
      const url = new URL(this.serverUrl);
      if (request.type === 'join_room') url.searchParams.set('room', request.roomCode);
      const socket = new WebSocket(url.href);
      this.ws = socket;
      this.handshakeTimeout = setTimeout(() => this.failConnection(), 10000);
      socket.onopen = () => this.send(request);
      socket.onmessage = this.handleMessage.bind(this);
      socket.onclose = () => {
        this.ws = null;
        this.clearHandshake();
        this.stopPingLoop();
        if (!this.roomCode || !this.reconnectToken || this.retryCount >= 4) {
          this.failConnection();
          return;
        }
        this.setStatus('reconnecting');
        this.retryCount++;
        this.reconnectTimeout = setTimeout(() => {
          this.reconnectTimeout = null;
          if (this.roomCode && this.reconnectToken) {
            this.connect({
              type: 'join_room', roomCode: this.roomCode,
              playerName: this.playerName, reconnectToken: this.reconnectToken
            });
          }
        }, 2500);
      };
    } catch {
      this.failConnection();
    }
  }

  private clearHandshake(): void {
    if (this.handshakeTimeout) clearTimeout(this.handshakeTimeout);
    this.handshakeTimeout = null;
  }

  private failConnection(): void {
    this.disconnect();
    this.callbacks.onError?.('CONNECTION_FAILED', 'Could not connect to FortLite. Please try again.');
  }

  private setStatus(newStatus: ConnectionStatus): void {
    this.status = newStatus;
    this.callbacks.onStatusChange?.(newStatus);
  }

  get connectionStatus(): ConnectionStatus {
    return this.status;
  }

  get currentPing(): number {
    return this.pingMs;
  }

  createRoom(playerName: string, mode: 'solo' | 'duos' = 'solo'): void {
    this.connect({ type: 'create_room', playerName, mode });
  }

  joinRoom(roomCode: string, playerName: string): void {
    const code = roomCode.toUpperCase().trim();
    let reconnectToken: string | undefined;
    try {
      reconnectToken = sessionStorage.getItem(`fortlite_token_${code}`) ?? undefined;
    } catch { /* Storage is optional. */ }
    this.connect({ type: 'join_room', roomCode: code, playerName, reconnectToken });
  }

  toggleReady(isReady: boolean): void {
    this.send({
      type: 'toggle_ready',
      isReady
    });
  }

  startMatch(): void {
    this.send({
      type: 'start_match'
    });
  }

  send(msg: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    this.pingInterval = setInterval(() => {
      this.send({
        type: 'ping',
        clientTime: Date.now()
      });
    }, 2000);
  }

  private stopPingLoop(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  private handleMessage(event: MessageEvent): void {
    try {
      const msg = JSON.parse(event.data as string) as ServerMessage;

      switch (msg.type) {
        case 'room_created':
        case 'room_joined': {
          this.clearHandshake();
          this.retryCount = 0;
          this.roomCode = msg.roomCode;
          this.playerId = msg.playerId;
          this.reconnectToken = msg.reconnectToken;
          this.isHost = msg.isHost;
          try {
            sessionStorage.setItem(`fortlite_token_${msg.roomCode}`, msg.reconnectToken);
          } catch { /* In-memory reconnect still works. */ }
          this.setStatus('connected');
          this.startPingLoop();
          break;
        }

        case 'lobby_update': {
          this.isHost = msg.players.some(player => player.id === this.playerId && player.isHost);
          this.callbacks.onLobbyUpdate?.(msg.players, msg.countdown);
          break;
        }

        case 'match_starting': {
          if (!this.matchStarted) {
            this.matchStarted = true;
            this.callbacks.onMatchStarting?.(msg);
          }
          break;
        }

        case 'world_snapshot': {
          this.callbacks.onWorldSnapshot?.(msg);
          break;
        }

        case 'shot_broadcast': {
          this.callbacks.onShotEvent?.(msg);
          break;
        }

        case 'damage_event': {
          this.callbacks.onDamageEvent?.(msg);
          break;
        }

        case 'elimination_event': {
          this.callbacks.onEliminationEvent?.(msg);
          break;
        }

        case 'build_event': {
          this.callbacks.onBuildEvent?.(msg);
          break;
        }

        case 'loot_event': {
          this.callbacks.onLootEvent?.(msg);
          break;
        }

        case 'match_ended': {
          this.callbacks.onMatchEnded?.(msg);
          break;
        }

        case 'pong': {
          this.pingMs = Math.max(1, Date.now() - msg.clientTime);
          this.callbacks.onPingUpdate?.(this.pingMs);
          break;
        }

        case 'error': {
          this.disconnect();
          this.callbacks.onError?.(msg.code, msg.message);
          break;
        }
      }
    } catch {
      // Ignore
    }
  }

  disconnect(): void {
    this.clearHandshake();
    this.stopPingLoop();
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
    this.setStatus('disconnected');
  }
}
