'use strict';

/**
 * Server-side rules for the hunt.
 *
 * One process holds every room. Positions are integrated here at 20 Hz from
 * each player's stick input, so neither phone decides where anyone is.
 * The hunter never receives the hider's coordinates; the hider only receives
 * the hunter's when they are inside the torch light.
 */

const crypto = require('crypto');
const maps = require('./maps');

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const CODE_LENGTH = 4;
const MAX_ROOMS = 300;
const ROOM_TTL_MS = 6 * 60 * 60 * 1000;
const EMPTY_TTL_MS = 30 * 60 * 1000;
const MAX_NAME = 16;

const TICK_MS = 50;
const ROUND_SECONDS = 120;
const COUNTDOWN_MS = 3200;
const ROUND_END_MS = 8000;
const WINS_NEEDED = 2;
const SEATS = ['A', 'B', 'C', 'D'];
const CHARACTERS = ['hoodie', 'coat', 'scrubs', 'dress'];

function cleanCharacter(value) {
  const id = String(value == null ? '' : value).toLowerCase();
  return CHARACTERS.indexOf(id) >= 0 ? id : CHARACTERS[0];
}
// The rules are one hunter and one hider. Raising MAX_PLAYERS and giving the
// extra seats a role is all a four-seat game needs later.
const MAX_PLAYERS = 2;

const PLAYER_RADIUS = 0.32;
const SPEED = { hunter: 2.95, hider: 2.65 };
const CATCH_DISTANCE = 0.62;
const TORCH_RANGE = 2.6;
const SENSE_RANGE = 12;
const SIGHT_RANGE = 9.5;
const SEARCH_RANGE = 1.7;
const SEARCH_COOLDOWN_MS = 1400;
const HIDE_RANGE = 1.0;

function cleanName(value) {
  const name = String(value == null ? '' : value)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME);
  return name || null;
}

function randomToken() {
  return crypto.randomBytes(12).toString('hex');
}

function newCode(store) {
  for (let attempt = 0; attempt < 2000; attempt += 1) {
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i += 1) code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    if (!store.rooms.has(code)) return code;
  }
  throw new Error('no room codes left');
}

function seatOf(room, id) {
  if (!room || !id) return null;
  for (var i = 0; i < room.players.length; i += 1) {
    if (room.players[i].id === id) return room.players[i];
  }
  return null;
}

function otherSeat(room, id) {
  for (var i = 0; i < room.players.length; i += 1) {
    if (room.players[i].id !== id) return room.players[i];
  }
  return null;
}

function other(id) {
  return id === 'A' ? 'B' : 'A';
}

function createStore(options) {
  const opts = options || {};
  return {
    rooms: new Map(),
    options: {
      roundSeconds: opts.roundSeconds || ROUND_SECONDS,
      countdownMs: opts.countdownMs || COUNTDOWN_MS,
      roundEndMs: opts.roundEndMs || ROUND_END_MS
    }
  };
}

function roomOf(store, code) {
  if (!code) return null;
  return store.rooms.get(String(code).toUpperCase().trim()) || null;
}

function makePlayer(id, name, socketId, character) {
  return {
    id,
    name: cleanName(name) || (id === 'A' ? 'Player 1' : 'Player 2'),
    token: randomToken(),
    socketId,
    connected: true,
    voiceReady: false,
    role: null,
    wins: 0,
    character: cleanCharacter(character)
  };
}

// ---------------------------------------------------------------- geometry

function isWall(map, x, y) {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  if (cx < 0 || cy < 0 || cx >= map.w || cy >= map.h) return true;
  return map.grid[cy][cx] === 1;
}

function blocked(map, x, y) {
  const r = PLAYER_RADIUS;
  const corners = [
    [x - r, y - r],
    [x + r, y - r],
    [x - r, y + r],
    [x + r, y + r]
  ];
  for (const corner of corners) {
    if (isWall(map, corner[0], corner[1])) return true;
  }
  return false;
}

function moveActor(map, actor, dx, dy, speed, dt) {
  const length = Math.hypot(dx, dy);
  if (!length) return;
  const nx = dx / length;
  const ny = dy / length;
  const stepX = nx * speed * dt;
  const stepY = ny * speed * dt;
  if (!blocked(map, actor.x + stepX, actor.y)) actor.x += stepX;
  if (!blocked(map, actor.x, actor.y + stepY)) actor.y += stepY;
}

// ---------------------------------------------------------------- doors

function setDoor(io, room, door, open) {
  if (!door || door.open === open) return false;
  const round = room.round;
  if (!round || !round.map) return false;
  door.open = open;
  const row = round.map.grid[door.y];
  if (row && row[door.x] !== undefined) row[door.x] = open ? 0 : 1;
  emitBoth(io, room, 'door', { id: door.id, open });
  return true;
}

function doorAction(store, io, room, playerId, doorId) {
  const round = room.round;
  if (!round || room.status !== 'hunt') return { ok: false, error: 'Not now.' };
  const role = roleOf(room, playerId);
  const actor = role === 'hunter' ? round.hunter : round.hider;
  if (!actor) return { ok: false, error: 'Not now.' };
  const door = (round.doors || []).find((d) => d.id === doorId);
  if (!door) return { ok: false, error: 'That door is gone.' };
  if (Math.hypot(door.x + 0.5 - actor.x, door.y + 0.5 - actor.y) > 2.3) {
    return { ok: false, error: 'Too far from that door.' };
  }
  if (door.open) {
    const hunterNear = Math.hypot(door.x + 0.5 - round.hunter.x, door.y + 0.5 - round.hunter.y) < 0.8;
    const hiderNear = Math.hypot(door.x + 0.5 - round.hider.x, door.y + 0.5 - round.hider.y) < 0.8;
    if (hunterNear || hiderNear) return { ok: false, error: 'Someone is standing in it.' };
  }
  setDoor(io, room, door, !door.open);
  pushState(io, room);
  return { ok: true, open: door.open };
}

// ---------------------------------------------------------------- emit

function emitTo(io, room, playerId, event, payload) {
  const player = seatOf(room, playerId);
  if (player && player.connected && player.socketId) io.to(player.socketId).emit(event, payload);
}

function emitBoth(io, room, event, payload) {
  room.players.forEach((player) => emitTo(io, room, player.id, event, payload));
}

// ---------------------------------------------------------------- rounds

function levelForRound(room, roundNumber) {
  const id = Math.min(maps.LEVELS.length, room.startLevel + roundNumber - 1);
  return maps.level(id);
}

function roleOf(room, playerId) {
  if (!room.round) return null;
  return room.round.hunterId === playerId ? 'hunter' : 'hider';
}

function roundPayload(room, playerId) {
  const map = room.round.map;
  return {
    round: room.round.number,
    role: roleOf(room, playerId),
    level: {
      id: map.id,
      name: map.name,
      blurb: map.blurb,
      w: map.w,
      h: map.h,
      grid: map.grid,
      rooms: map.rooms || [],
      hunterSpawn: map.hunterSpawn,
      hiderSpawn: map.hiderSpawn,
      doors: map.doors || [],
      spots: map.spots
    },
    endsAt: room.round.endsAt,
    scores: { you: seatOf(room, playerId).wins, partner: otherSeat(room, playerId).wins },
    winsNeeded: WINS_NEEDED,
    hunterName: seatOf(room, room.round.hunterId).name,
    hiderName: seatOf(room, room.round.hiderId).name
  };
}

function beginRound(io, room) {
  const number = room.roundNumber + 1;
  room.roundNumber = number;
  const map = levelForRound(room, number);
  const hunterSeat = room.players[(number - 1) % room.players.length];
  const hiderSeat = room.players[number % room.players.length];
  const hunterId = hunterSeat.id;
  const hiderId = hiderSeat.id;
  room.players.forEach((player) => {
    player.role = player.id === hunterId ? 'hunter' : player.id === hiderId ? 'hider' : 'resting';
  });

  room.status = 'countdown';
  room.phaseEndsAt = Date.now() + room.store.options.countdownMs;
  // the round gets its own copy of the grid so a closed door blocks movement,
  // sight and the bot's pathfinding without touching the cached level
  const grid = map.grid.map((row) => row.slice());
  const doors = (map.doors || []).map((d) => ({ id: d.id, x: d.x, y: d.y, dir: d.dir, open: false }));
  doors.forEach((d) => { if (grid[d.y] && grid[d.y][d.x] === 0) grid[d.y][d.x] = 1; });
  const mapView = Object.assign({}, map, { grid });
  room.round = {
    number,
    map: mapView,
    doors,
    hunterId,
    hiderId,
    hunter: { x: map.hunterSpawn.x, y: map.hunterSpawn.y, input: { x: 0, y: 0 } },
    hider: { x: map.hiderSpawn.x, y: map.hiderSpawn.y, input: { x: 0, y: 0 }, hidden: false, spotId: null },
    startedAt: 0,
    endsAt: 0,
    searchReadyAt: 0,
    lastSearch: null,
    result: null
  };
  room.touchedAt = Date.now();

  emitTo(io, room, 'A', 'round', roundPayload(room, 'A'));
  emitTo(io, room, 'B', 'round', roundPayload(room, 'B'));
  pushState(io, room);
}

function startHunt(io, room) {
  room.status = 'hunt';
  room.round.startedAt = Date.now();
  room.round.endsAt = Date.now() + room.store.options.roundSeconds * 1000;
  room.phaseEndsAt = room.round.endsAt;
  emitBoth(io, room, 'huntStarted', { endsAt: room.round.endsAt });
  pushState(io, room);
}

function endRound(io, room, winnerRole, reason) {
  if (room.status !== 'hunt') return;
  const round = room.round;
  const winnerId = winnerRole === 'hunter' ? round.hunterId : round.hiderId;
  seatOf(room, winnerId).wins += 1;
  round.result = { winnerRole, reason, winnerId };
  room.status = 'roundEnd';
  room.phaseEndsAt = Date.now() + room.store.options.roundEndMs;
  room.touchedAt = Date.now();

  const scores = {};
  room.players.forEach((player) => {
    scores[player.id] = player.wins;
  });
  const payload = {
    winnerRole,
    reason,
    winnerId,
    winnerName: seatOf(room, winnerId).name,
    scores
  };

  const champion = room.players.find((player) => player.wins >= WINS_NEEDED);
  const matchOver = Boolean(champion);
  if (matchOver) {
    const matchWinner = champion.id;
    room.status = 'matchEnd';
    room.phaseEndsAt = 0;
    room.matchWinner = matchWinner;
    emitBoth(io, room, 'roundEnded', payload);
    emitBoth(io, room, 'matchEnded', {
      winnerId: matchWinner,
      winnerName: champion.name,
      scores
    });
  } else {
    emitBoth(io, room, 'roundEnded', payload);
  }
  pushState(io, room);
}

// ---------------------------------------------------------------- snapshot

function lineOfSight(map, ax, ay, bx, by) {
  const steps = Math.ceil(Math.hypot(bx - ax, by - ay) * 5);
  for (let i = 1; i < steps; i += 1) {
    const t = i / steps;
    const x = Math.floor(ax + (bx - ax) * t);
    const y = Math.floor(ay + (by - ay) * t);
    if (!map.grid[y] || map.grid[y][x] === 1) return false;
  }
  return true;
}

function snapshot(room, playerId) {
  const partnerId = other(playerId);
  const me = seatOf(room, playerId);
  const partner = seatOf(room, partnerId);
  const round = room.round;

  const base = {
    code: room.code,
    you: playerId,
    youName: me ? me.name : null,
    status: room.status,
    partner: { present: Boolean(partner), name: partner ? partner.name : null, connected: Boolean(partner && partner.connected) },
    // the whole table, so a four-seat mode is a UI job later
    seats: room.players.map((seat) => ({ id: seat.id, name: seat.name, connected: seat.connected, wins: seat.wins, role: seat.role || null })),
    maxPlayers: MAX_PLAYERS,
    startLevel: room.startLevel,
    levels: maps.levelList(),
    roundNumber: room.roundNumber,
    scores: { you: me ? me.wins : 0, partner: partner ? partner.wins : 0 },
    winsNeeded: WINS_NEEDED,
    voice: { youReady: Boolean(me && me.voiceReady), partnerReady: Boolean(partner && partner.voiceReady) },
    phaseEndsIn: room.phaseEndsAt ? Math.max(0, room.phaseEndsAt - Date.now()) : 0,
    matchWinner: room.matchWinner || null,
    role: null
  };

  if (!round || (room.status !== 'hunt' && room.status !== 'countdown' && room.status !== 'roundEnd')) return base;

  const role = roleOf(room, playerId);
  const isHunter = role === 'hunter';
  const self = isHunter ? round.hunter : round.hider;
  const them = isHunter ? round.hider : round.hunter;

  base.role = role;
  base.doors = (round.doors || []).map((d) => ({ id: d.id, open: d.open }));
  base.character = me ? me.character : 'hoodie';
  base.partnerCharacter = partner ? partner.character : 'coat';
  base.self = { x: self.x, y: self.y };
  base.timeLeft = Math.max(0, round.endsAt - Date.now());

  const nearDoor = (round.doors || []).find((d) => Math.hypot(d.x + 0.5 - self.x, d.y + 0.5 - self.y) <= 2.0);
  base.nearDoor = nearDoor ? { id: nearDoor.id, open: nearDoor.open } : null;

  const dist = Math.hypot(them.x - self.x, them.y - self.y);
  const proximity = Math.max(0, Math.min(1, 1 - dist / SENSE_RANGE));

  if (isHunter) {
    // the hunter gets a feeling, never a position
    base.heartbeat = round.hider.hidden ? 0 : Math.round(proximity * 100) / 100;
    base.signal = Math.round(proximity * 100) / 100;
    base.canSearch = Date.now() >= round.searchReadyAt;
    const hunterSight = !round.hider.hidden && dist <= SIGHT_RANGE && lineOfSight(round.map, round.hunter.x, round.hunter.y, round.hider.x, round.hider.y);
    base.opponentVisible = hunterSight;
    if (hunterSight) {
      base.opponent = { x: Math.round(round.hider.x * 100) / 100, y: Math.round(round.hider.y * 100) / 100 };
      base.opponentCharacter = partner ? partner.character : 'hoodie';
    }
    base.searchCooldown = Math.max(0, round.searchReadyAt - Date.now());
    base.lastSearch = round.lastSearch;
  } else {
    base.proximity = Math.round(proximity * 100) / 100;
    base.hidden = round.hider.hidden;
    base.spotId = round.hider.spotId;
    const inSight = !round.hider.hidden && dist <= SIGHT_RANGE && lineOfSight(round.map, round.hunter.x, round.hunter.y, round.hider.x, round.hider.y);
    base.hunterVisible = inSight;
    base.opponentVisible = inSight;
    if (inSight) {
      base.opponent = { x: Math.round(round.hunter.x * 100) / 100, y: Math.round(round.hunter.y * 100) / 100 };
      base.opponentCharacter = partner ? partner.character : 'coat';
    }
    if (base.hunterVisible) base.hunter = { x: round.hunter.x, y: round.hunter.y };
    const near = round.map.spots.find((s) => Math.hypot(s.x + 0.5 - round.hider.x, s.y + 0.5 - round.hider.y) <= HIDE_RANGE);
    base.nearSpot = near ? { id: near.id, kind: near.kind, label: near.label } : null;
  }

  return base;
}

function pushState(io, room) {
  emitTo(io, room, 'A', 'state', snapshot(room, 'A'));
  emitTo(io, room, 'B', 'state', snapshot(room, 'B'));
}

// ---------------------------------------------------------------- actions

function createRoom(store, io, socket, name, solo, character) {
  if (store.rooms.size >= MAX_ROOMS) return { ok: false, error: 'The server is full right now. Try again in a minute.' };
  const code = newCode(store);
  const room = {
    code,
    store,
    createdAt: Date.now(),
    touchedAt: Date.now(),
    status: 'lobby',
    startLevel: 1,
    roundNumber: 0,
    round: null,
    players: solo ? [makePlayer('A', name, socket.id, character), makeBot('B')] : [makePlayer('A', name, socket.id, character)],
    phaseEndsAt: 0,
    matchWinner: null
  };
  store.rooms.set(code, room);
  socket.join(code);
  socket.data.roomCode = code;
  socket.data.playerId = 'A';
  if (solo) {
    startMatch(store, io, room, 'A');
    const live = snapshot(room, 'A');
    const owner = seatOf(room, 'A');
    return { ok: true, code, playerId: 'A', token: owner.token, solo: true, state: live };
  }
  const state = snapshot(room, 'A');
  emitTo(io, room, 'A', 'state', state);
  const host = seatOf(room, 'A');
  return { ok: true, code, playerId: 'A', token: host.token, state };
}

function joinRoom(store, io, socket, code, name, character) {
  const room = roomOf(store, code);
  if (!room) return { ok: false, error: 'No room with that code. Check the four letters.' };
  if (room.status !== 'lobby') return { ok: false, error: 'That match has already started.' };
  if (room.players.length >= MAX_PLAYERS) return { ok: false, error: 'That room already has two players.' };

  const taken = room.players.map((player) => player.id);
  const seat = SEATS.find((id) => taken.indexOf(id) === -1);
  if (!seat) return { ok: false, error: 'That room is full.' };

  const joined = makePlayer(seat, name, socket.id, character);
  room.players.push(joined);
  room.touchedAt = Date.now();
  socket.join(room.code);
  socket.data.roomCode = room.code;
  socket.data.playerId = seat;

  room.players.forEach((player) => {
    if (player.id !== seat) emitTo(io, room, player.id, 'partnerJoined', { name: joined.name });
  });
  pushState(io, room);
  return { ok: true, code: room.code, playerId: seat, token: joined.token, state: snapshot(room, seat) };
}

function rejoinRoom(store, io, socket, code, playerId, token) {
  const room = roomOf(store, code);
  if (!room) return { ok: false, error: 'That room is gone. Start a new one.' };
  const player = seatOf(room, playerId);
  if (!player || player.token !== token) return { ok: false, error: 'Could not restore that seat.' };
  player.socketId = socket.id;
  player.connected = true;
  room.touchedAt = Date.now();
  socket.join(room.code);
  socket.data.roomCode = room.code;
  socket.data.playerId = playerId;

  emitTo(io, room, other(playerId), 'partnerBack', { name: player.name });
  if (room.round) emitTo(io, room, playerId, 'round', roundPayload(room, playerId));
  pushState(io, room);
  return { ok: true, code: room.code, playerId, token, state: snapshot(room, playerId) };
}

function setLevel(store, io, room, playerId, levelId) {
  if (room.status !== 'lobby') return { ok: false, error: 'The level is locked once the match starts.' };
  if (playerId !== 'A') return { ok: false, error: 'Only the host picks the level.' };
  const id = Number(levelId);
  if (!maps.LEVELS.some((l) => l.id === id)) return { ok: false, error: 'Unknown level.' };
  room.startLevel = id;
  room.touchedAt = Date.now();
  pushState(io, room);
  return { ok: true };
}

function startMatch(store, io, room, playerId) {
  if (room.status !== 'lobby') return { ok: false, error: 'Already started.' };
  if (playerId !== 'A') return { ok: false, error: 'Only the host starts the match.' };
  const opponent = otherSeat(room, playerId);
  if (!opponent || !opponent.connected) return { ok: false, error: 'Your partner has not joined yet.' };
  room.players.forEach((seat) => {
    seat.wins = 0;
  });
  room.roundNumber = 0;
  room.matchWinner = null;
  beginRound(io, room);
  return { ok: true };
}

function setInput(store, room, playerId, payload) {
  const round = room.round;
  if (!round || room.status !== 'hunt') return { ok: false };
  const rawX = Number(payload && payload.x);
  const rawY = Number(payload && payload.y);
  const x = Number.isFinite(rawX) ? Math.max(-1, Math.min(1, rawX)) : 0;
  const y = Number.isFinite(rawY) ? Math.max(-1, Math.min(1, rawY)) : 0;
  const actor = round.hunterId === playerId ? round.hunter : round.hider;
  actor.input = { x, y };
  return { ok: true };
}

function hide(store, io, room, playerId, spotId) {
  const round = room.round;
  if (!round || room.status !== 'hunt') return { ok: false, error: 'The hunt is not running.' };
  if (round.hiderId !== playerId) return { ok: false, error: 'Only the hider can hide.' };
  if (round.hider.hidden) return { ok: false, error: 'You are already hidden.' };
  const spot = round.map.spots.find((s) => s.id === spotId);
  if (!spot) return { ok: false, error: 'No such hiding spot.' };
  const dist = Math.hypot(spot.x + 0.5 - round.hider.x, spot.y + 0.5 - round.hider.y);
  if (dist > HIDE_RANGE) return { ok: false, error: 'Get closer to it first.' };

  round.hider.hidden = true;
  round.hider.spotId = spot.id;
  round.hider.x = spot.x + 0.5;
  round.hider.y = spot.y + 0.5;
  round.hider.input = { x: 0, y: 0 };
  room.touchedAt = Date.now();
  pushState(io, room);
  return { ok: true, spot: { id: spot.id, label: spot.label } };
}

function unhide(store, io, room, playerId) {
  const round = room.round;
  if (!round || room.status !== 'hunt') return { ok: false, error: 'The hunt is not running.' };
  if (round.hiderId !== playerId) return { ok: false, error: 'Only the hider can do that.' };
  if (!round.hider.hidden) return { ok: false, error: 'You are not hidden.' };
  const spot = round.map.spots.find((s) => s.id === round.hider.spotId);
  round.hider.hidden = false;
  round.hider.spotId = null;
  if (spot) {
    round.hider.x = spot.x + 0.5;
    round.hider.y = spot.y + 0.5;
  }
  room.touchedAt = Date.now();
  pushState(io, room);
  return { ok: true };
}

function search(store, io, room, playerId, spotId) {
  const round = room.round;
  if (!round || room.status !== 'hunt') return { ok: false, error: 'The hunt is not running.' };
  if (round.hunterId !== playerId) return { ok: false, error: 'Only the hunter can search.' };
  const now = Date.now();
  if (now < round.searchReadyAt) return { ok: false, error: 'Catch your breath first.' };
  const spot = round.map.spots.find((s) => s.id === spotId);
  if (!spot) return { ok: false, error: 'No such hiding spot.' };
  const dist = Math.hypot(spot.x + 0.5 - round.hunter.x, spot.y + 0.5 - round.hunter.y);
  if (dist > SEARCH_RANGE) return { ok: false, error: 'Too far to reach it.' };

  round.searchReadyAt = now + SEARCH_COOLDOWN_MS;
  const found = round.hider.hidden && round.hider.spotId === spot.id;
  round.lastSearch = { spotId: spot.id, found, at: now, label: spot.label };

  if (found) {
    round.hider.hidden = false;
    round.hider.spotId = null;
    emitTo(io, room, round.hiderId, 'caught', { reason: 'found' });
    endRound(io, room, 'hunter', 'caught');
    return { ok: true, found: true };
  }
  emitTo(io, room, round.hunterId, 'searchEmpty', { spotId: spot.id, label: spot.label });
  pushState(io, room);
  return { ok: true, found: false };
}

function leaveRoom(store, io, room, playerId) {
  const partnerId = other(playerId);
  const leaver = seatOf(room, playerId);
  const partner = otherSeat(room, playerId);
  if (partner) {
    emitTo(io, room, partner.id, 'roomClosed', { name: leaver ? leaver.name : 'Your partner' });
    if (partner.socketId) {
      const socket = io.sockets.sockets.get(partner.socketId);
      if (socket) {
        socket.leave(room.code);
        socket.data.roomCode = null;
        socket.data.playerId = null;
      }
    }
  }
  store.rooms.delete(room.code);
  return { ok: true, closed: true };
}

function again(store, io, room, playerId) {
  if (room.status !== 'matchEnd') return { ok: false, error: 'The match is still running.' };
  if (playerId !== 'A') return { ok: false, error: 'Only the host starts a new match.' };
  room.players.forEach((seat) => {
    seat.wins = 0;
    seat.role = null;
  });
  room.roundNumber = 0;
  room.matchWinner = null;
  room.status = 'lobby';
  room.round = null;
  room.phaseEndsAt = 0;
  room.touchedAt = Date.now();
  pushState(io, room);
  return { ok: true };
}

function setVoiceReady(store, io, room, playerId, ready) {
  const player = seatOf(room, playerId);
  if (!player) return { ok: false };
  player.voiceReady = Boolean(ready);
  room.touchedAt = Date.now();
  emitTo(io, room, other(playerId), 'voiceState', { ready: player.voiceReady, name: player.name });
  pushState(io, room);
  return { ok: true };
}


// ---------------------------------------------------------------- the house (solo bot)

const BOT_NAME = 'The House';

function makeBot(seat) {
  // the house wears a coat
  return {
    id: seat,
    name: BOT_NAME,
    token: randomToken(),
    socketId: null,
    connected: true,
    voiceReady: false,
    role: null,
    wins: 0,
    character: 'coat',
    bot: true
  };
}

// Breadth first over the real grid, so the bot walks corridors like a person.
function bfsPath(map, fromX, fromY, toX, toY) {
  const w = map.w;
  const h = map.h;
  const grid = map.grid;
  const start = { x: Math.floor(fromX), y: Math.floor(fromY) };
  const goal = { x: Math.floor(toX), y: Math.floor(toY) };
  if (!grid[goal.y] || grid[goal.y][goal.x] !== 0) return [];
  const key = (x, y) => y * w + x;
  const prev = new Int32Array(w * h).fill(-1);
  const seen = new Uint8Array(w * h);
  const queue = [start];
  seen[key(start.x, start.y)] = 1;
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head];
    head += 1;
    if (cur.x === goal.x && cur.y === goal.y) {
      const path = [];
      let k = key(cur.x, cur.y);
      while (k !== -1) {
        path.push({ x: k % w, y: Math.floor(k / w) });
        k = prev[k];
      }
      path.reverse();
      path.shift();
      return path;
    }
    const around = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let i = 0; i < around.length; i += 1) {
      const nx = cur.x + around[i][0];
      const ny = cur.y + around[i][1];
      if (nx < 1 || ny < 1 || nx >= w - 1 || ny >= h - 1) continue;
      if (grid[ny][nx] !== 0) continue;
      const k = key(nx, ny);
      if (seen[k]) continue;
      seen[k] = 1;
      prev[k] = key(cur.x, cur.y);
      queue.push({ x: nx, y: ny });
    }
  }
  return [];
}

function followPath(brain, actor) {
  if (!brain.path || !brain.path.length) {
    actor.input = { x: 0, y: 0 };
    return;
  }
  let next = brain.path[0];
  while (next && Math.hypot(next.x + 0.5 - actor.x, next.y + 0.5 - actor.y) < 0.3) {
    brain.path.shift();
    next = brain.path[0];
  }
  if (!next) {
    actor.input = { x: 0, y: 0 };
    return;
  }
  actor.input = { x: next.x + 0.5 - actor.x, y: next.y + 0.5 - actor.y };
}

// One bot seat, playing either side. It never gets information a person would
// not have: no hunter can see a hidden hider, and the hider only runs when the
// hunter is close enough to be heard.
function botThink(room, io, now) {
  const round = room.round;
  if (!round || room.status !== 'hunt') return;
  const bot = room.players.find((player) => player.bot);
  if (!bot) return;
  if (!room.brain) {
    room.brain = { path: [], target: null, nextThink: 0, fleeUntil: 0 };
  }
  const brain = room.brain;
  const map = round.map;
  const isHunter = round.hunterId === bot.id;
  const botActor = isHunter ? round.hunter : round.hider;
  (round.doors || []).forEach((d) => {
    if (d.open) return;
    if (Math.hypot(d.x + 0.5 - botActor.x, d.y + 0.5 - botActor.y) < 1.4) setDoor(io, room, d, true);
  });

  if (isHunter) {
    const hunter = round.hunter;
    const hider = round.hider;
    const dist = Math.hypot(hider.x - hunter.x, hider.y - hunter.y);

    if (!hider.hidden && dist < 5.5) {
      hunter.input = { x: hider.x - hunter.x, y: hider.y - hunter.y };
      brain.path = [];
      brain.target = null;
      brain.nextThink = now + 400;
      return;
    }

    const target = brain.target;
    if (target) {
      const dSpot = Math.hypot(target.x + 0.5 - hunter.x, target.y + 0.5 - hunter.y);
      if (dSpot <= SEARCH_RANGE - 0.2) {
        hunter.input = { x: 0, y: 0 };
        if (now >= round.searchReadyAt) {
          search(room.store, io, room, bot.id, target.id);
          brain.target = null;
          brain.path = [];
          brain.nextThink = now + 900;
        }
        return;
      }
    }

    if (now >= brain.nextThink || !brain.path.length) {
      let best = null;
      let bestScore = Infinity;
      for (let i = 0; i < map.spots.length; i += 1) {
        const spot = map.spots[i];
        if (round.lastSearch && round.lastSearch.spotId === spot.id && now - round.lastSearch.at < 9000) continue;
        const d = Math.hypot(spot.x + 0.5 - hunter.x, spot.y + 0.5 - hunter.y);
        const score = d + Math.random() * 7;
        if (score < bestScore) {
          bestScore = score;
          best = spot;
        }
      }
      brain.target = best;
      brain.path = best ? bfsPath(map, hunter.x, hunter.y, best.x, best.y) : [];
      brain.nextThink = now + 5000;
    }
    followPath(brain, hunter);
    return;
  }

  const hider = round.hider;
  const hunter = round.hunter;
  const dist = Math.hypot(hider.x - hunter.x, hider.y - hunter.y);

  if (hider.hidden) {
    if (dist < 2.6 && now > brain.fleeUntil) {
      unhide(room.store, io, room, bot.id);
      brain.fleeUntil = now + 3500;
      brain.target = null;
      brain.path = [];
    }
    return;
  }

  if (dist < 2.1) {
    hider.input = { x: hider.x - hunter.x, y: hider.y - hunter.y };
    brain.path = [];
    brain.target = null;
    brain.nextThink = now + 600;
    return;
  }

  const target = brain.target;
  if (target) {
    const dSpot = Math.hypot(target.x + 0.5 - hider.x, target.y + 0.5 - hider.y);
    if (dSpot <= HIDE_RANGE - 0.15) {
      hide(room.store, io, room, bot.id, target.id);
      brain.target = null;
      brain.path = [];
      brain.nextThink = now + 2200;
      return;
    }
  }

  if (now >= brain.nextThink || !brain.path.length) {
    let best = null;
    let bestScore = -Infinity;
    for (let i = 0; i < map.spots.length; i += 1) {
      const spot = map.spots[i];
      const dh = Math.hypot(spot.x + 0.5 - hunter.x, spot.y + 0.5 - hunter.y);
      const dm = Math.hypot(spot.x + 0.5 - hider.x, spot.y + 0.5 - hider.y);
      const score = dh * 1.7 - dm + Math.random() * 5;
      if (score > bestScore) {
        bestScore = score;
        best = spot;
      }
    }
    brain.target = best;
    brain.path = best ? bfsPath(map, hider.x, hider.y, best.x, best.y) : [];
    brain.nextThink = now + 7000;
  }
  followPath(brain, hider);
}

// ---------------------------------------------------------------- tick

function tickRoom(io, room, now, dt) {
  if (room.status === 'countdown') {
    if (now >= room.phaseEndsAt) startHunt(io, room);
    return;
  }
  if (room.status === 'roundEnd') {
    if (now >= room.phaseEndsAt) beginRound(io, room);
    return;
  }
  if (room.status !== 'hunt') return;

  const round = room.round;
  const map = round.map;

  botThink(room, io, now);
  const bot = room.players.find((player) => player.bot);
  const botHider = bot && round.hiderId === bot.id;
  const botHunter = bot && round.hunterId === bot.id;
  if (!round.hider.hidden) {
    moveActor(map, round.hider, round.hider.input.x, round.hider.input.y, SPEED.hider * (botHider ? 0.9 : 1), dt);
  }
  moveActor(map, round.hunter, round.hunter.input.x, round.hunter.input.y, SPEED.hunter * (botHunter ? 0.86 : 1), dt);

  const dist = Math.hypot(round.hider.x - round.hunter.x, round.hider.y - round.hunter.y);
  if (!round.hider.hidden && dist <= CATCH_DISTANCE) {
    emitTo(io, room, round.hiderId, 'caught', { reason: 'grabbed' });
    endRound(io, room, 'hunter', 'caught');
    return;
  }
  if (now >= round.endsAt) endRound(io, room, 'hider', 'survived');
}

function tick(store, io) {
  const now = Date.now();
  const dt = TICK_MS / 1000;
  for (const room of store.rooms.values()) {
    tickRoom(io, room, now, dt);
    if (room.status === 'hunt' || room.status === 'countdown' || room.status === 'roundEnd') pushState(io, room);
  }
}

function sweep(store) {
  const now = Date.now();
  for (const [code, room] of store.rooms) {
    const idle = now - room.touchedAt;
    const anyone = room.players.some((player) => player.connected && !player.bot);
    if (idle > ROOM_TTL_MS || (!anyone && idle > EMPTY_TTL_MS)) store.rooms.delete(code);
  }
}

function handleDisconnect(store, io, socket) {
  const code = socket.data && socket.data.roomCode;
  const playerId = socket.data && socket.data.playerId;
  if (!code || !playerId) return;
  const room = store.rooms.get(code);
  if (!room) return;
  const player = seatOf(room, playerId);
  if (!player || player.socketId !== socket.id) return;
  player.connected = false;
  player.voiceReady = false;
  room.touchedAt = Date.now();
  emitTo(io, room, other(playerId), 'partnerLeft', { name: player.name });
  pushState(io, room);
}

// ---------------------------------------------------------------- sockets

function attach(store, io, socket) {
  const reply = (ack) => (result) => {
    if (typeof ack === 'function') ack(result);
  };

  const roomFor = (ack) => {
    const code = socket.data && socket.data.roomCode;
    const room = code ? store.rooms.get(code) : null;
    if (!room) {
      if (typeof ack === 'function') reply(ack)({ ok: false, error: 'You are not in a room. Reload and start again.' });
      return null;
    }
    return room;
  };

  socket.on('create', (payload, ack) => reply(ack)(createRoom(store, io, socket, payload && payload.name, payload && payload.solo, payload && payload.character)));
  socket.on('join', (payload, ack) => reply(ack)(joinRoom(store, io, socket, payload && payload.code, payload && payload.name, payload && payload.character)));
  socket.on('rejoin', (payload, ack) => reply(ack)(rejoinRoom(store, io, socket, payload && payload.code, payload && payload.playerId, payload && payload.token)));

  socket.on('level', (payload, ack) => {
    const room = roomFor(ack);
    if (!room) return;
    reply(ack)(setLevel(store, io, room, socket.data.playerId, payload && payload.levelId));
  });

  socket.on('start', (payload, ack) => {
    const room = roomFor(ack);
    if (!room) return;
    reply(ack)(startMatch(store, io, room, socket.data.playerId));
  });

  socket.on('input', (payload) => {
    const room = roomFor(null);
    if (!room) return;
    setInput(store, room, socket.data.playerId, payload);
  });

  socket.on('door', (payload, ack) => {
    const room = roomFor(ack);
    if (!room) return;
    reply(ack)(doorAction(store, io, room, socket.data.playerId, payload && payload.id));
  });

  socket.on('hide', (payload, ack) => {
    const room = roomFor(ack);
    if (!room) return;
    reply(ack)(hide(store, io, room, socket.data.playerId, payload && payload.spotId));
  });

  socket.on('unhide', (payload, ack) => {
    const room = roomFor(ack);
    if (!room) return;
    reply(ack)(unhide(store, io, room, socket.data.playerId));
  });

  socket.on('search', (payload, ack) => {
    const room = roomFor(ack);
    if (!room) return;
    reply(ack)(search(store, io, room, socket.data.playerId, payload && payload.spotId));
  });

  socket.on('voice', (payload, ack) => {
    const room = roomFor(ack);
    if (!room) return;
    reply(ack)(setVoiceReady(store, io, room, socket.data.playerId, payload && payload.ready));
  });

  ['offer', 'answer', 'ice'].forEach((kind) => {
    socket.on('rtc-' + kind, (payload) => {
      const room = roomFor(null);
      if (!room) return;
      emitTo(io, room, other(socket.data.playerId), 'rtc-' + kind, payload);
    });
  });

  socket.on('sync', (payload, ack) => {
    const room = roomFor(ack);
    if (!room) return;
    reply(ack)({ ok: true, state: snapshot(room, socket.data.playerId) });
  });

  socket.on('again', (payload, ack) => {
    const room = roomFor(ack);
    if (!room) return;
    reply(ack)(again(store, io, room, socket.data.playerId));
  });

  socket.on('leave', (payload, ack) => {
    const room = roomFor(ack);
    if (!room) return;
    const result = leaveRoom(store, io, room, socket.data.playerId);
    socket.leave(room.code);
    socket.data.roomCode = null;
    socket.data.playerId = null;
    reply(ack)(result);
  });

  socket.on('disconnect', () => handleDisconnect(store, io, socket));
}

module.exports = {
  createStore,
  attach,
  tick,
  sweep,
  snapshot,
  TICK_MS,
  WINS_NEEDED,
  levelForRound,
  ROUND_SECONDS
};
