'use strict';

/**
 * Solo mode: the bot has to move, hide, hunt and search like a person.
 * Drives the rules module directly, no sockets, no browser.
 *
 *   node test/solo.js
 */

const game = require('../src/game');

let passed = 0;
const failures = [];

function ok(label, cond, extra) {
  if (cond) {
    passed += 1;
    console.log('  ok   ' + label + (extra ? '  (' + extra + ')' : ''));
  } else {
    failures.push(label);
    console.log('  FAIL ' + label + (extra ? '  (' + extra + ')' : ''));
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fakeIo() {
  const events = [];
  return {
    events,
    to: () => ({ emit: (name, payload) => events.push({ name, payload }) }),
    sockets: { sockets: new Map() }
  };
}

function fakeSocket(id) {
  const handlers = {};
  return {
    id,
    data: {},
    handlers,
    join() {},
    leave() {},
    on(name, fn) {
      handlers[name] = fn;
    }
  };
}

function call(socket, name, payload) {
  return new Promise((resolve) => {
    socket.handlers[name](payload || {}, resolve);
  });
}

(async () => {
  const store = game.createStore({ countdownMs: 200, roundEndMs: 200, roundSeconds: 60 });
  const io = fakeIo();
  const socket = fakeSocket('sock-human');
  game.attach(store, io, socket);

  const created = await call(socket, 'create', { name: 'Joey', solo: true });
  ok('solo room starts at once', created.ok && created.state.status === 'countdown', created.state && created.state.status);

  const code = created.code;
  const room = store.rooms.get(code);
  ok('the house takes the empty seat', room.players.length === 2 && room.players[1].bot === true);

  // run the clock
  const started = Date.now();
  let hiderMoved = 0;
  let hiderHid = false;
  let hunterMoved = 0;
  let searched = false;
  let lastHider = null;
  let lastHunter = null;

  while (Date.now() - started < 12000) {
    game.tick(store, io);
    const round = room.round;
    if (round && room.status === 'hunt') {
      const hider = { x: round.hider.x, y: round.hider.y };
      const hunter = { x: round.hunter.x, y: round.hunter.y };
      if (lastHider && Math.hypot(hider.x - lastHider.x, hider.y - lastHider.y) > 0.05) hiderMoved += 1;
      if (lastHunter && Math.hypot(hunter.x - lastHunter.x, hunter.y - lastHunter.y) > 0.05) hunterMoved += 1;
      if (round.hider.hidden) hiderHid = true;
      if (round.lastSearch) searched = true;
      lastHider = hider;
      lastHunter = hunter;
    }
    await sleep(game.TICK_MS);
  }

  ok('the house moves as the hider', hiderMoved > 20, hiderMoved + ' moving ticks');
  ok('the house hides in a spot', hiderHid);

  // end the round so the seats swap: now the house hunts
  if (room.round) room.round.endsAt = Date.now() - 1;
  const swapStart = Date.now();
  hunterMoved = 0;
  searched = false;
  lastHunter = null;
  lastHider = null;
  let botIsHunter = false;
  while (Date.now() - swapStart < 22000) {
    game.tick(store, io);
    const round = room.round;
    if (round && room.status === 'hunt') {
      const bot = room.players.find((player) => player.bot);
      if (round.hunterId === bot.id) botIsHunter = true;
      const hunter = { x: round.hunter.x, y: round.hunter.y };
      if (lastHunter && Math.hypot(hunter.x - lastHunter.x, hunter.y - lastHunter.y) > 0.05) hunterMoved += 1;
      if (round.lastSearch) searched = true;
      lastHunter = hunter;
    }
    await sleep(game.TICK_MS);
  }
  ok('the seats swap after a round', botIsHunter);
  ok('the house hunts and searches', hunterMoved > 10 && searched, 'moved ' + hunterMoved + ', searched ' + searched);

  console.log('');
  console.log(passed + ' passed, ' + failures.length + ' failed');
  if (failures.length) process.exit(1);
  process.exit(0);
})();
