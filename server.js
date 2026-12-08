const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('UNO Relay Server OK');
});

const wss = new WebSocketServer({ server });
const rooms = new Map();

function generateRoomCode() {
  let code;
  do {
    code = 'UNO-' + Math.floor(1000 + Math.random() * 9000);
  } while (rooms.has(code));
  return code;
}

function safeSend(ws, data) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(data));
  }
}

wss.on('connection', (ws) => {
  ws.roomCode = null;
  ws.role = null;

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type === 'create_room') {
      const code = generateRoomCode();
      rooms.set(code, { host: ws, guest: null });
      ws.roomCode = code;
      ws.role = 'host';
      safeSend(ws, { type: 'room_created', code });
      return;
    }

    if (msg.type === 'join_room') {
      const code = String(msg.code || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        safeSend(ws, { type: 'error', message: `Room ${code} nahi mila!` });
        return;
      }
      if (room.guest && room.guest.readyState === 1) {
        safeSend(ws, { type: 'error', message: `Room ${code} full hai!` });
        return;
      }
      room.guest = ws;
      ws.roomCode = code;
      ws.role = 'guest';
      safeSend(ws, { type: 'joined_room', code });
      safeSend(room.host, { type: 'opponent_joined', code });
      return;
    }

    if (msg.type === 'enc_packet') {
      const room = rooms.get(ws.roomCode);
      if (!room) return;
      const target = ws.role === 'host' ? room.guest : room.host;
      safeSend(target, msg);
    }
  });

  ws.on('close', () => {
    if (!ws.roomCode) return;
    const room = rooms.get(ws.roomCode);
    if (!room) return;
    if (ws.role === 'host') {
      safeSend(room.guest, { type: 'opponent_left', message: 'Host ne room band kar diya.' });
      rooms.delete(ws.roomCode);
    } else if (ws.role === 'guest') {
      room.guest = null;
      safeSend(room.host, { type: 'opponent_left', message: 'Opponent disconnect ho gaya.' });
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`UNO Relay Server running on port ${PORT}`);
});
