import { DurableObject } from 'cloudflare:workers';
import { enterRoom } from '../handshake.ts';
import { MatchRoom, RECONNECT_GRACE_PERIOD_MS } from '../matchRoom.ts';
import { generateRandomRoomCode, isValidRoomCode } from '../protocol.ts';

interface Env {
  ROOMS: DurableObjectNamespace<FortLiteRoom>;
}

export default {
  fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return Response.json({ status: 'ok', service: 'FortLite' });
    }
    if (url.pathname !== '/' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected a WebSocket', { status: 426 });
    }
    const origin = request.headers.get('Origin');
    if (origin && origin !== 'https://chudgames.vercel.app' &&
        !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
      return new Response('Unknown game origin', { status: 403 });
    }
    // Route before upgrading. Only the server chooses codes for new rooms.
    const code = url.searchParams.get('room') ?? generateRandomRoomCode();
    if (!isValidRoomCode(code)) return new Response('Invalid code', { status: 400 });
    return env.ROOMS.getByName(code).fetch(request);
  }
};

// Rooms are ephemeral. A live socket keeps its own 20 Hz simulation resident.
export class FortLiteRoom extends DurableObject<Env> {
  private room?: MatchRoom;
  private expiry?: ReturnType<typeof setTimeout>;
  private idle?: ReturnType<typeof setTimeout>;

  private disposeRoom() {
    clearTimeout(this.expiry);
    clearTimeout(this.idle);
    const room = this.room;
    this.room = undefined;
    room?.dispose();
  }

  fetch(request: Request) {
    const code = this.ctx.id.name!;
    const creating = !new URL(request.url).searchParams.has('room');
    const { 0: client, 1: socket } = new WebSocketPair();
    socket.accept();
    let joined: MatchRoom | undefined;
    const timeout = setTimeout(() => socket.close(1008, 'Join timed out'), 10000);
    socket.addEventListener('message', ({ data }) => {
      if (typeof data !== 'string' || data.length > 4096) {
        socket.close(1008, 'Invalid message');
        return;
      }
      if (joined) {
        joined.handleMessage(socket, data);
        return;
      }
      clearTimeout(timeout);
      joined = enterRoom(socket, data, {
        createRoom: () => {
          if (!creating || this.room) return;
          this.room = new MatchRoom(code);
          this.expiry = setTimeout(() => this.disposeRoom(), 3600000);
          return this.room;
        },
        getRoom: requested => !creating && requested === code ? this.room : undefined
      });
      if (joined) clearTimeout(this.idle);
      else socket.close(1008, 'Cannot enter room');
    });
    const leave = () => {
      clearTimeout(timeout);
      if (!joined || joined !== this.room) return;
      joined.handleDisconnect(socket);
      joined = undefined;
      if (!this.room.activeClientCount) {
        clearTimeout(this.idle);
        this.idle = setTimeout(() => this.disposeRoom(), RECONNECT_GRACE_PERIOD_MS);
      }
    };
    socket.addEventListener('close', leave);
    socket.addEventListener('error', leave);
    return new Response(null, { status: 101, webSocket: client });
  }
}
