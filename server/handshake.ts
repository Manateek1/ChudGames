import type { MatchRoom } from './matchRoom.ts';
import type { MatchSocket } from './types.ts';
import { isValidRoomCode, type ClientMessage } from './protocol.ts';

interface Rooms {
  createRoom(): MatchRoom | undefined;
  getRoom(code: string): MatchRoom | undefined;
}

// Both server transports use the same first message and admission checks.
export function enterRoom(ws: MatchSocket, raw: string, rooms: Rooms): MatchRoom | undefined {
  function reject(code: string, message: string) {
    ws.send(JSON.stringify({ type: 'error', code, message }));
    return undefined;
  }

  let msg: ClientMessage;
  try {
    msg = JSON.parse(raw);
  } catch {
    return reject('INVALID_JSON', 'Malformed request.');
  }
  if (!msg || (msg.type !== 'create_room' && msg.type !== 'join_room') ||
      typeof msg.playerName !== 'string') {
    return reject('INVALID_REQUEST', 'Create or join a room first.');
  }
  const creating = msg.type === 'create_room';
  if (msg.type === 'join_room' && !isValidRoomCode(msg.roomCode)) {
    return reject('INVALID_CODE', 'Enter a valid 6-character room code.');
  }
  const room = msg.type === 'create_room' ? rooms.createRoom() : rooms.getRoom(msg.roomCode);
  if (!room) {
    return creating
      ? reject('ROOM_BUSY', 'Could not reserve a room. Try again.')
      : reject('ROOM_NOT_FOUND', 'Room not found. Check the code or ask the host for a new one.');
  }
  const token = msg.type === 'join_room' ? msg.reconnectToken : undefined;
  if (!room.canAcceptClient(token)) {
    return room.isFull
      ? reject('ROOM_FULL', 'This match is full.')
      : reject('MATCH_STARTED', 'This match has already started.');
  }
  const { client, isReconnect } = room.createOrJoinClient(ws, msg.playerName, token);
  ws.send(JSON.stringify({
    type: creating ? 'room_created' : 'room_joined',
    roomCode: room.roomCode,
    playerId: client.id,
    reconnectToken: client.reconnectToken,
    isHost: client.isHost,
    players: creating ? undefined : []
  }));
  // The UI needs its player ID and room code before processing the roster.
  room.broadcastLobbyUpdate();
  if (isReconnect && room.state === 'in_game' && room.matchStart) {
    room.send(client, room.matchStart);
  }
  return room;
}
