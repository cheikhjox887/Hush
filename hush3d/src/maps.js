'use strict';

/**
 * Level generation for the hunt.
 *
 * Every map is a grid of cells: 1 is wall, 0 is floor. Levels are built from a
 * seeded BSP so a level always looks the same for both players and always
 * connects, but each level is bigger, with more rooms, more corridors and more
 * dead ends than the one before it.
 */

function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function blank(w, h) {
  const grid = [];
  for (let y = 0; y < h; y += 1) {
    const row = [];
    for (let x = 0; x < w; x += 1) row.push(1);
    grid.push(row);
  }
  return grid;
}

function carveRoom(grid, room) {
  for (let y = room.y; y < room.y + room.h; y += 1) {
    for (let x = room.x; x < room.x + room.w; x += 1) grid[y][x] = 0;
  }
}

function carveCorridor(grid, a, b) {
  // L shaped: horizontal first, then vertical. Always at least one cell wide.
  const ax = Math.floor(a.x + a.w / 2);
  const ay = Math.floor(a.y + a.h / 2);
  const bx = Math.floor(b.x + b.w / 2);
  const by = Math.floor(b.y + b.h / 2);
  const stepX = ax < bx ? 1 : -1;
  for (let x = ax; x !== bx + stepX; x += stepX) grid[ay][x] = 0;
  const stepY = ay < by ? 1 : -1;
  for (let y = ay; y !== by + stepY; y += stepY) grid[y][bx] = 0;
}

function split(room, depth, rand, out) {
  const minRoom = 3;
  const canSplitH = room.h >= minRoom * 2 + 1;
  const canSplitV = room.w >= minRoom * 2 + 1;
  if (depth <= 0 || (!canSplitH && !canSplitV)) {
    out.push(room);
    return;
  }
  const horizontal = canSplitH && (!canSplitV || rand() < 0.5);
  if (horizontal) {
    const cut = minRoom + Math.floor(rand() * (room.h - minRoom * 2));
    split({ x: room.x, y: room.y, w: room.w, h: cut }, depth - 1, rand, out);
    split({ x: room.x, y: room.y + cut + 1, w: room.w, h: room.h - cut - 1 }, depth - 1, rand, out);
  } else {
    const cut = minRoom + Math.floor(rand() * (room.w - minRoom * 2));
    split({ x: room.x, y: room.y, w: cut, h: room.h }, depth - 1, rand, out);
    split({ x: room.x + cut + 1, y: room.y, w: room.w - cut - 1, h: room.h }, depth - 1, rand, out);
  }
}

function isFloor(grid, x, y) {
  return grid[y] && grid[y][x] === 0;
}

function deadEndStubs(grid, rand, count) {
  const h = grid.length;
  const w = grid[0].length;
  let made = 0;
  let guard = 0;
  while (made < count && guard < 500) {
    guard += 1;
    const x = 1 + Math.floor(rand() * (w - 2));
    const y = 1 + Math.floor(rand() * (h - 2));
    if (!isFloor(grid, x, y)) continue;
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ];
    const [dx, dy] = dirs[Math.floor(rand() * 4)];
    const length = 2 + Math.floor(rand() * 2);
    let clear = true;
    for (let i = 1; i <= length; i += 1) {
      const nx = x + dx * i;
      const ny = y + dy * i;
      if (!isFloor(grid, nx, ny)) {
        clear = false;
        break;
      }
    }
    if (!clear) continue;
    // only carve where the far end is still inside the map
    const endX = x + dx * (length + 1);
    const endY = y + dy * (length + 1);
    if (endX <= 0 || endY <= 0 || endX >= w - 1 || endY >= h - 1) continue;
    for (let i = 1; i <= length; i += 1) grid[y + dy * i][x + dx * i] = 0;
    made += 1;
  }
}

function flood(grid, start) {
  const h = grid.length;
  const w = grid[0].length;
  const seen = new Set();
  const queue = [start];
  seen.add(`${start.x},${start.y}`);
  while (queue.length) {
    const { x, y } = queue.pop();
    const around = [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1]
    ];
    for (const [nx, ny] of around) {
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (grid[ny][nx] !== 0) continue;
      const key = `${nx},${ny}`;
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push({ x: nx, y: ny });
    }
  }
  return seen;
}

function centerOf(room) {
  return { x: Math.floor(room.x + room.w / 2), y: Math.floor(room.y + room.h / 2) };
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

const SPOT_LABELS = {
  locker: 'Locker',
  table: 'Under the table',
  curtain: 'Behind the curtain',
  cupboard: 'Cupboard',
  bed: 'Under the bed',
  door: 'Behind the door'
};

const LEVELS = [
  { id: 1, name: 'The Apartment', seed: 10421, w: 35, h: 23, depth: 4, stubs: 8, spots: 15, blurb: 'Half a floor of flats, one long hallway, nowhere safe for long.' },
  { id: 2, name: 'The Basement', seed: 73391, w: 47, h: 31, depth: 5, stubs: 14, spots: 28, blurb: 'Long corridors, dead ends, more doors than you can watch.' },
  { id: 3, name: 'The Facility', seed: 51277, w: 63, h: 41, depth: 6, stubs: 20, spots: 46, blurb: 'The whole floor. Rooms inside rooms, and the lights are out.' }
];

function buildLevel(def) {
  const rand = mulberry32(def.seed);
  const grid = blank(def.w, def.h);
  const rooms = [];
  split({ x: 1, y: 1, w: def.w - 2, h: def.h - 2 }, def.depth, rand, rooms);

  // keep rooms away from the outer wall
  const kept = rooms.filter((room) => room.w >= 3 && room.h >= 3);
  kept.forEach((room) => carveRoom(grid, room));

  // connect each room to the next, plus a couple of loops so there are choices
  for (let i = 1; i < kept.length; i += 1) carveCorridor(grid, kept[i - 1], kept[i]);
  const loops = Math.max(1, Math.floor(kept.length / 3));
  for (let i = 0; i < loops; i += 1) {
    const a = kept[Math.floor(rand() * kept.length)];
    const b = kept[Math.floor(rand() * kept.length)];
    if (a !== b) carveCorridor(grid, a, b);
  }

  deadEndStubs(grid, rand, def.stubs);

  const centers = kept.map(centerOf);
  const spawnA = centers[0];
  let spawnB = centers[centers.length - 1];
  let best = -1;
  for (const c of centers) {
    const d = distance(spawnA, c);
    if (d > best) {
      best = d;
      spawnB = c;
    }
  }

  const reachable = flood(grid, spawnA);
  // trim anything the flood cannot reach so the map has no orphan pockets
  for (let y = 0; y < def.h; y += 1) {
    for (let x = 0; x < def.w; x += 1) {
      if (grid[y][x] === 0 && !reachable.has(`${x},${y}`)) grid[y][x] = 1;
    }
  }

  // Hiding spots come in kinds, and the kind follows the shape of the space:
  // corners get cupboards and beds, walls get lockers and curtains, open floor
  // gets tables. Every level has a mix of all of them.
  const candidates = [];
  for (let y = 1; y < def.h - 1; y += 1) {
    for (let x = 1; x < def.w - 1; x += 1) {
      if (grid[y][x] !== 0) continue;
      const up = grid[y - 1][x] === 1;
      const down = grid[y + 1][x] === 1;
      const left = grid[y][x - 1] === 1;
      const right = grid[y][x + 1] === 1;
      const walls = (up ? 1 : 0) + (down ? 1 : 0) + (left ? 1 : 0) + (right ? 1 : 0);
      if (distance({ x, y }, spawnA) < 3.5 || distance({ x, y }, spawnB) < 3.5) continue;
      candidates.push({ x, y, walls, up, down, left, right });
    }
  }

  const kindFor = (cell) => {
    if (cell.walls >= 2) {
      const corner = (cell.up || cell.down) && (cell.left || cell.right);
      if (corner) return 'cupboard';
      return cell.up && cell.down ? 'curtain' : 'bed';
    }
    if (cell.walls === 1) return cell.up || cell.left ? 'locker' : 'door';
    return 'table';
  };

  const byKind = { locker: [], curtain: [], table: [], cupboard: [], bed: [], door: [] };
  for (const cell of candidates) {
    const kind = kindFor(cell);
    if (byKind[kind]) byKind[kind].push(cell);
  }

  const budget = def.spots;
  const chosen = [];
  const takeFrom = (kind, howMany) => {
    const pool = byKind[kind] || [];
    let taken = 0;
    for (const cell of pool) {
      if (taken >= howMany || chosen.length >= budget) break;
      if (chosen.some((c) => Math.abs(c.x - cell.x) + Math.abs(c.y - cell.y) < 2)) continue;
      chosen.push({ x: cell.x, y: cell.y, kind });
      taken += 1;
    }
  };

  const mix = [
    ['locker', 0.25],
    ['table', 0.2],
    ['curtain', 0.2],
    ['cupboard', 0.15],
    ['bed', 0.1],
    ['door', 0.1]
  ];
  for (const [kind, share] of mix) takeFrom(kind, Math.max(1, Math.round(budget * share)));
  // top up from whatever the level has plenty of
  for (const [kind] of mix) {
    if (chosen.length >= budget) break;
    takeFrom(kind, budget - chosen.length);
  }
  for (const kind of Object.keys(byKind)) {
    if (chosen.length >= budget) break;
    takeFrom(kind, budget - chosen.length);
  }

  chosen.sort((a, b) => a.y - b.y || a.x - b.x);
  const spots = chosen.map((cell, index) => ({
    id: `S${index + 1}`,
    x: cell.x,
    y: cell.y,
    kind: cell.kind,
    label: SPOT_LABELS[cell.kind] || 'Hiding spot'
  }));

  // Doorways: an opening in a room wall. A wide gap is an archway and stays
  // open; a gap of one or two cells gets a door you open yourself.
  const doors = [];
  const doorSeen = new Set();
  const taken = new Set(spots.map((spot) => spot.x + ':' + spot.y));
  const floorAt = (x, y) => grid[y] && grid[y][x] === 0;
  const placeDoor = (x, y, dir) => {
    const key = x + ':' + y;
    if (doorSeen.has(key) || taken.has(key)) return;
    if (distance({ x, y }, spawnA) < 2.5 || distance({ x, y }, spawnB) < 2.5) return;
    doorSeen.add(key);
    doors.push({ id: 'D' + (doors.length + 1), x, y, dir });
  };
  const scanEdge = (cells, dir) => {
    let run = [];
    const flush = () => {
      if (run.length && run.length <= 2) {
        const mid = run[Math.floor(run.length / 2)];
        placeDoor(mid[0], mid[1], dir);
      }
      run = [];
    };
    cells.forEach((cell) => {
      const open = floorAt(cell[0], cell[1]) && floorAt(cell[2], cell[3]);
      if (open) run.push([cell[0], cell[1]]);
      else flush();
    });
    flush();
  };
  kept.forEach((room) => {
    const top = [];
    const bottom = [];
    for (let x = room.x; x < room.x + room.w; x += 1) {
      top.push([x, room.y, x, room.y - 1]);
      bottom.push([x, room.y + room.h - 1, x, room.y + room.h]);
    }
    scanEdge(top, 'n');
    scanEdge(bottom, 's');
    const left = [];
    const right = [];
    for (let y = room.y; y < room.y + room.h; y += 1) {
      left.push([room.x, y, room.x - 1, y]);
      right.push([room.x + room.w - 1, y, room.x + room.w, y]);
    }
    scanEdge(left, 'w');
    scanEdge(right, 'e');
  });

  // a phone should not carry a hundred swinging doors, so thin them out evenly
  const doorCap = 16 + def.id * 10;
  let finalDoors = doors;
  if (doors.length > doorCap) {
    const stride = Math.ceil(doors.length / doorCap);
    finalDoors = doors.filter((d, i) => i % stride === 0);
  }
  finalDoors = finalDoors.map((d, i) => Object.assign({}, d, { id: 'D' + (i + 1) }));

  return {
    id: def.id,
    name: def.name,
    blurb: def.blurb,
    w: def.w,
    h: def.h,
    grid,
    rooms: kept,
    doors: finalDoors,
    spots,
    hunterSpawn: { x: spawnA.x + 0.5, y: spawnA.y + 0.5 },
    hiderSpawn: { x: spawnB.x + 0.5, y: spawnB.y + 0.5 }
  };
}

const CACHE = new Map();

function level(id) {
  const def = LEVELS.find((l) => l.id === id) || LEVELS[0];
  if (!CACHE.has(def.id)) CACHE.set(def.id, buildLevel(def));
  return CACHE.get(def.id);
}

function levelList() {
  return LEVELS.map((def) => {
    const built = level(def.id);
    return { id: def.id, name: def.name, blurb: def.blurb, w: def.w, h: def.h, spots: built.spots.length };
  });
}

function ascii(map) {
  const lines = [];
  for (let y = 0; y < map.h; y += 1) {
    let line = '';
    for (let x = 0; x < map.w; x += 1) line += map.grid[y][x] === 1 ? '#' : '.';
    lines.push(line);
  }
  return lines.join('\n');
}

module.exports = { level, levelList, LEVELS, ascii, buildLevel, mulberry32, SPOT_LABELS };
