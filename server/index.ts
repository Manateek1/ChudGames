import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { RoomManager } from './roomManager.ts';
import { enterRoom } from './handshake.ts';

const PORT = Number(process.env.PORT || 8080);
const roomManager = new RoomManager();

const server = http.createServer((req, res) => {
  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.url === '/health' || req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      status: 'ok',
      service: 'FortLite Dedicated Match Server',
      activeRooms: roomManager.roomCount,
      time: new Date().toISOString()
    }));
    return;
  }

  res.writeHead(404);
  res.end();
});

const wss = new WebSocketServer({ server });

wss.on('connection', (ws: WebSocket) => {
  let currentRoom: ReturnType<typeof roomManager.getRoom> | null = null;

  ws.on('message', (data: Buffer | string) => {
    const raw = data.toString();

    if (!currentRoom) {
      currentRoom = enterRoom(ws, raw, roomManager) ?? null;
    } else {
      currentRoom.handleMessage(ws, raw);
    }
  });

  ws.on('close', () => {
    if (currentRoom) {
      currentRoom.handleDisconnect(ws);
    }
  });

  ws.on('error', (err) => {
    console.error('[WebSocket Error]', err);
    if (currentRoom) {
      currentRoom.handleDisconnect(ws);
    }
  });
});

server.listen(PORT, () => {
  console.log(`[FortLite Match Server] Running on http://localhost:${PORT} (WebSocket ready)`);
});

process.on('SIGINT', () => {
  roomManager.dispose();
  server.close(() => process.exit(0));
});

process.on('SIGTERM', () => {
  roomManager.dispose();
  server.close(() => process.exit(0));
});
