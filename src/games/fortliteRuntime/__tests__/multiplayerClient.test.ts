import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FortLiteNetworkClient } from '../multiplayer/client';

class Socket {
  static OPEN = 1;
  static current: Socket;
  url: string;
  readyState = Socket.OPEN;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  send = vi.fn();
  close = vi.fn(() => this.onclose?.());

  constructor(url: string) {
    this.url = url;
    Socket.current = this;
  }

  receive(data: object) {
    this.onmessage?.({ data: JSON.stringify(data) });
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', Socket);
});

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('routes joins to the room and resends the identity on reconnect without restarting play', () => {
  const onMatchStarting = vi.fn();
  const client = new FortLiteNetworkClient({ onMatchStarting }, 'wss://game.test/');
  client.joinRoom('abcdef', 'Pat');
  const first = Socket.current;
  expect(first.url).toBe('wss://game.test/?room=ABCDEF');
  first.onopen?.();
  const joined = { type: 'room_joined', roomCode: 'ABCDEF', playerId: 'pat', reconnectToken: 'token' };
  first.receive(joined);
  first.receive({ type: 'lobby_update', players: [{ id: 'pat', isHost: true }] });
  expect(client.isHost).toBe(true);
  first.receive({ type: 'match_starting' });
  first.close();
  vi.advanceTimersByTime(2500);
  const second = Socket.current;
  expect(second).not.toBe(first);
  expect(second.url).toBe(first.url);
  second.onopen?.();
  expect(JSON.parse(second.send.mock.calls[0][0])).toMatchObject({
    type: 'join_room', roomCode: 'ABCDEF', reconnectToken: 'token'
  });
  second.receive(joined);
  second.receive({ type: 'match_starting' });
  expect(onMatchStarting).toHaveBeenCalledTimes(1);
  client.disconnect();
  expect(vi.getTimerCount()).toBe(0);
});

it('ends a stalled handshake and cancels pending work on an intentional leave', () => {
  const onError = vi.fn();
  const client = new FortLiteNetworkClient({ onError }, 'wss://game.test/');
  client.createRoom('Pat');
  vi.advanceTimersByTime(10000);
  expect(onError).toHaveBeenCalledTimes(1);
  expect(Socket.current.close).toHaveBeenCalledOnce();
  client.createRoom('Pat');
  client.disconnect();
  vi.advanceTimersByTime(10000);
  expect(onError).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});
