/*
 * NULL Grades game rooms.
 *
 * One Durable Object per pair of friends. It only passes small JSON messages
 * between the two players in that room and remembers the latest game start, so
 * a friend who opens the chat a little later can still join. No chat text and
 * no account data is stored here.
 */

const MAX_PLAYERS = 2;
const MAX_MESSAGE_BYTES = 8192;
const SESSION_TTL_MS = 15 * 60 * 1000;
const EMPTY_ROOM_GRACE_MS = 30000;
const SITE_ORIGIN = 'https://glaxyias.github.io';
const CLIENT_URL = 'https://glaxyias.github.io/chat/nx-games.js?v=20261201games2';
const ROOM_RE = /^[a-z0-9][a-z0-9-]{5,63}$/;
const RELAY_TYPES = new Set(['start', 'state', 'action', 'join', 'end']);

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store',
    },
  });
}

function socketsOf(state) {
  try {
    return state.getWebSockets();
  } catch (e) {
    return [];
  }
}

function send(ws, message) {
  try {
    ws.send(JSON.stringify(message));
  } catch (e) { /* the socket closed between the check and the send */ }
}

function broadcast(state, message, skip) {
  const text = JSON.stringify(message);
  for (const ws of socketsOf(state)) {
    if (ws === skip) continue;
    try { ws.send(text); } catch (e) { /* ignore a dead socket */ }
  }
}

function allowedOrigin(request) {
  const origin = request.headers.get('Origin') || '';
  // Browsers always send Origin on a WebSocket. Command-line probes may omit
  // it, but another website cannot pretend to be this one.
  if (!origin) return true;
  return origin === SITE_ORIGIN || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin);
}

function validSession(session) {
  if (!session || typeof session !== 'object') return false;
  if (typeof session.id !== 'string' || session.id.length < 4 || session.id.length > 80) return false;
  if (!['ttt', 'scramble', 'rps'].includes(session.game)) return false;
  if (typeof session.host !== 'string' || !session.host) return false;
  return JSON.stringify(session).length < 6000;
}

export class GameRoom {
  constructor(state) {
    this.state = state;
    this.handles = new Map();
  }

  remember(ws, handle) {
    const clean = String(handle || '').slice(0, 40);
    this.handles.set(ws, clean);
    try { ws.serializeAttachment({ handle: clean }); } catch (e) { /* old runtime */ }
  }

  handleOf(ws) {
    try {
      const data = ws.deserializeAttachment();
      if (data && typeof data.handle === 'string') return data.handle;
    } catch (e) { /* fall back to the map */ }
    return this.handles.get(ws) || '';
  }

  async fetch(request) {
    if ((request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') {
      return json({ ok: true, players: socketsOf(this.state).length });
    }
    if (!allowedOrigin(request)) return json({ error: 'bad origin' }, 403);

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    if (socketsOf(this.state).length >= MAX_PLAYERS) {
      this.state.acceptWebSocket(server);
      send(server, { t: 'full' });
      server.close(4001, 'This game room already has two players.');
      return new Response(null, { status: 101, webSocket: client });
    }

    this.state.acceptWebSocket(server);
    this.state.storage.deleteAlarm();
    const players = socketsOf(this.state).length;
    send(server, { t: 'players', n: players });
    broadcast(this.state, { t: 'players', n: players }, server);

    const stored = await this.state.storage.get('session');
    if (stored && stored.session && typeof stored.at === 'number' && Date.now() - stored.at < SESSION_TTL_MS) {
      send(server, { t: 'resume', session: stored.session });
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > MAX_MESSAGE_BYTES) return;
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch (e) {
      return;
    }
    if (!msg || typeof msg.t !== 'string') return;
    if (msg.t === 'hello') {
      const from = String(msg.from || '').slice(0, 40);
      this.remember(ws, from);
      broadcast(this.state, { t: 'hello', from }, ws);
      return;
    }
    if (!RELAY_TYPES.has(msg.t)) return;

    const handle = this.handleOf(ws);

    if (msg.t === 'start') {
      if (!validSession(msg.session)) return;
      const stored = await this.state.storage.get('session');
      if (stored && stored.session && stored.session.host !== handle) {
        // A game is already running in this room (both friends may have pressed
        // Play at the same moment). Tell the sender which game won, so both
        // friends end up on the same board instead of playing alone.
        send(ws, { t: 'resume', session: stored.session, forced: true });
        return;
      }
      await this.state.storage.put('session', { session: msg.session, at: Date.now() });
      broadcast(this.state, msg, ws);
      send(ws, { t: 'started', id: msg.session.id });
      return;
    }

    if (msg.t === 'state') {
      if (!validSession(msg.session)) return;
      const stored = await this.state.storage.get('session');
      if (!stored || !stored.session || stored.session.host !== handle) return;
      await this.state.storage.put('session', { session: msg.session, at: Date.now() });
      broadcast(this.state, msg, ws);
      return;
    }

    if (msg.t === 'end') {
      const stored = await this.state.storage.get('session');
      if (!stored || !msg.id || stored.session.id === msg.id) {
        await this.state.storage.delete('session');
      }
      broadcast(this.state, msg, ws);
      return;
    }

    broadcast(this.state, msg, ws);
  }

  scheduleEmptyCleanup() {
    this.state.storage.setAlarm(Date.now() + EMPTY_ROOM_GRACE_MS);
  }

  async alarm() {
    if (socketsOf(this.state).length === 0) {
      await this.state.storage.delete('session');
    }
  }

  webSocketClose(ws) {
    this.handles.delete(ws);
    const remaining = socketsOf(this.state).filter((s) => s !== ws);
    broadcast(this.state, { t: 'players', n: remaining.length });
    if (remaining.length === 0) this.scheduleEmptyCleanup();
  }

  webSocketError(ws) {
    this.handles.delete(ws);
    const remaining = socketsOf(this.state).filter((s) => s !== ws);
    broadcast(this.state, { t: 'players', n: remaining.length });
    if (remaining.length === 0) this.scheduleEmptyCleanup();
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/nx-games.js') {
      // Older cached copies of the voice launcher still ask the relay for the
      // game client. Send them to the copy that now lives on the site.
      return Response.redirect(CLIENT_URL, 302);
    }
    if (url.pathname === '/health' || url.pathname === '/') {
      return json({ ok: true, service: 'nx-game-room' });
    }
    const match = url.pathname.match(/^\/room\/([a-z0-9-]+)$/);
    if (!match || !ROOM_RE.test(match[1])) {
      return json({ error: 'bad room' }, 400);
    }
    const id = env.GAME_ROOM.idFromName('room-' + match[1]);
    return env.GAME_ROOM.get(id).fetch(request);
  },
};
