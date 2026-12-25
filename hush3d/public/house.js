/* HUSH 3D - the house.
 * Turns the grid the rules run on into rooms with doors, windows and the
 * furniture that belongs in each one. Static boxes are merged into a handful
 * of draw calls so it stays cheap on a phone.
 */
import * as THREE from '/vendor/three.module.js';
import { piece } from '/furniture.js';

const WALL_H = 2.7;

// ---------------------------------------------------------------- merging

function makeBuilder() {
  const groups = new Map();

  function bucket(key) {
    let b = groups.get(key);
    if (!b) {
      b = { pos: [], nor: [], uv: [], idx: [], count: 0 };
      groups.set(key, b);
    }
    return b;
  }

  function push(geo, matrix, key) {
    const b = bucket(key);
    const g = geo.clone();
    g.applyMatrix4(matrix);
    const pos = g.attributes.position.array;
    const nor = g.attributes.normal.array;
    const uv = g.attributes.uv ? g.attributes.uv.array : null;
    const base = b.count;
    for (let i = 0; i < pos.length; i += 1) b.pos.push(pos[i]);
    for (let i = 0; i < nor.length; i += 1) b.nor.push(nor[i]);
    if (uv) {
      for (let i = 0; i < uv.length; i += 1) b.uv.push(uv[i]);
    } else {
      const n = pos.length / 3;
      for (let i = 0; i < n; i += 1) b.uv.push(0, 0);
    }
    const index = g.index ? g.index.array : null;
    if (index) {
      for (let i = 0; i < index.length; i += 1) b.idx.push(index[i] + base);
    } else {
      const n = pos.length / 3;
      for (let i = 0; i < n; i += 1) b.idx.push(base + i);
    }
    b.count += pos.length / 3;
    g.dispose();
  }

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const v3 = new THREE.Vector3();
  const s3 = new THREE.Vector3(1, 1, 1);

  return {
    box(key, w, h, d, x, y, z, ry, rx) {
      const geo = new THREE.BoxGeometry(w, h, d);
      euler.set(rx || 0, ry || 0, 0);
      q.setFromEuler(euler);
      v3.set(x, y, z);
      m4.compose(v3, q, s3);
      push(geo, m4, key);
    },
    cyl(key, rTop, rBot, h, seg, x, y, z, rx, rz) {
      const geo = new THREE.CylinderGeometry(rTop, rBot, h, seg || 10);
      euler.set(rx || 0, 0, rz || 0);
      q.setFromEuler(euler);
      v3.set(x, y, z);
      m4.compose(v3, q, s3);
      push(geo, m4, key);
    },
    build(materials) {
      const out = new THREE.Group();
      groups.forEach((b, key) => {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
        geo.setIndex(b.idx);
        const mesh = new THREE.Mesh(geo, materials[key] || materials.wood);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        out.add(mesh);
      });
      return out;
    }
  };
}

// ---------------------------------------------------------------- materials

function canvasTex(size, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (repeat) t.repeat.set(repeat, repeat);
  return t;
}

function grain(g, size, amount, alpha) {
  for (let i = 0; i < amount; i += 1) {
    g.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,' + alpha + ')' : 'rgba(0,0,0,' + (alpha * 1.6) + ')';
    g.fillRect(Math.random() * size, Math.random() * size, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }
}

export function houseMaterials() {
  const wood = canvasTex(256, (g, s) => {
    g.fillStyle = '#3a2a1c';
    g.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 32) {
      const t = 0.8 + Math.random() * 0.4;
      g.fillStyle = 'rgba(' + Math.round(96 * t) + ',' + Math.round(66 * t) + ',' + Math.round(42 * t) + ',1)';
      g.fillRect(0, y + 1, s, 30);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(0, y, s, 2);
    }
    grain(g, s, 220, 0.06);
  });

  const fabric = canvasTex(256, (g, s) => {
    g.fillStyle = '#4a3d33';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < s; i += 3) {
      g.fillStyle = 'rgba(0,0,0,0.09)';
      g.fillRect(0, i, s, 1);
      g.fillStyle = 'rgba(255,255,255,0.03)';
      g.fillRect(i, 0, 1, s);
    }
    grain(g, s, 300, 0.05);
  });

  const porcelain = canvasTex(128, (g, s) => {
    g.fillStyle = '#cfd2d4';
    g.fillRect(0, 0, s, s);
    grain(g, s, 90, 0.04);
  });

  const stone = canvasTex(256, (g, s) => {
    g.fillStyle = '#2b2d31';
    g.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 64) {
      for (let x = 0; x < s; x += 64) {
        const t = 0.75 + Math.random() * 0.5;
        g.fillStyle = 'rgba(' + Math.round(72 * t) + ',' + Math.round(74 * t) + ',' + Math.round(78 * t) + ',1)';
        g.fillRect(x + 2, y + 2, 60, 60);
      }
    }
    grain(g, s, 200, 0.05);
  });

  return {
    wood: new THREE.MeshLambertMaterial({ map: wood, color: 0xa08a72 }),
    woodDark: new THREE.MeshLambertMaterial({ color: 0x3a2c20 }),
    fabric: new THREE.MeshLambertMaterial({ map: fabric, color: 0xb0a294 }),
    fabricRed: new THREE.MeshLambertMaterial({ color: 0x6d2b30 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.4, metalness: 0.75 }),
    porcelain: new THREE.MeshLambertMaterial({ map: porcelain, color: 0xdfe3e6 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x0a1420, roughness: 0.08, metalness: 0.4, transparent: true, opacity: 0.55 }),
    frame: new THREE.MeshLambertMaterial({ color: 0x241a12 }),
    art: new THREE.MeshLambertMaterial({ color: 0x5d4a3a }),
    stone: new THREE.MeshLambertMaterial({ map: stone, color: 0x8e9096 }),
    linen: new THREE.MeshLambertMaterial({ color: 0x9c9aa0 }),
    door: new THREE.MeshLambertMaterial({ map: wood, color: 0x7a5c40 }),
    doorPanel: new THREE.MeshLambertMaterial({ map: wood, color: 0x8d6c4c }),
    dark: new THREE.MeshLambertMaterial({ color: 0x141416 })
  };
}

// ---------------------------------------------------------------- rooms

function roomCentre(room) {
  return { x: room.x + room.w / 2, y: room.y + room.h / 2 };
}

function roomKind(room, index) {
  const area = room.w * room.h;
  const order = ['living', 'bedroom', 'kitchen', 'bathroom', 'bedroom', 'living'];
  if (area < 18) return 'bathroom';
  return order[index % order.length];
}

// Furniture is real geometry now: CC0 Kenney models, dropped against the walls
// of each room. Everything here is visual only, so nothing can trap a player.
function fillBedroom(b, add, room, cx, cy, clear) {
  const put = (name, x, z, ry, extra) => {
    if (!clear(x, z)) return;
    add(name, Object.assign({ x: x, z: z, ry: ry || 0 }, extra || {}));
  };
  put('bedDouble', cx, room.y + 1.15, 0);
  put('sideTableDrawers', cx - 1.05, room.y + 0.4, 0);
  put('sideTableDrawers', cx + 1.05, room.y + 0.4, 0);
  put('lampRoundTable', cx + 1.05, room.y + 0.4, 0, { y: 0.6 });
  put('bookcaseClosedDoors', room.x + 0.55, cy + 0.9, Math.PI / 2);
  put('cabinetBedDrawer', room.x + room.w - 0.5, cy - 0.7, -Math.PI / 2);
  put('rugRound', cx, cy + 0.9, 0);
  if (clear(cx, room.y + 0.4)) {
    b.box('frame', 0.72, 0.92, 0.05, cx, 1.72, room.y + 0.05);
    b.box('art', 0.6, 0.8, 0.03, cx, 1.72, room.y + 0.08);
  }
}

function fillLiving(b, add, room, cx, cy, clear) {
  const put = (name, x, z, ry, extra) => {
    if (!clear(x, z)) return;
    add(name, Object.assign({ x: x, z: z, ry: ry || 0 }, extra || {}));
  };
  put('loungeSofaLong', cx, room.y + 0.75, 0);
  put('tableCoffee', cx, cy + 0.35, 0);
  put('rugRectangle', cx, cy + 0.35, 0);
  put('loungeSofa', room.x + 0.75, cy + 0.35, Math.PI / 2);
  put('chairRounded', cx + 1.15, cy + 0.9, -0.6);
  put('cabinetTelevision', cx, room.y + room.h - 0.4, Math.PI);
  put('televisionModern', cx, room.y + room.h - 0.28, Math.PI, { y: 0.52 });
  put('bookcaseOpen', room.x + room.w - 0.45, cy - 0.4, -Math.PI / 2);
  put('pottedPlant', room.x + 0.6, room.y + room.h - 0.7, 0);
  put('lampRoundTable', cx - 1.1, cy + 0.9, 0);
  if (clear(cx, room.y + 0.6)) {
    b.box('frame', 1.1, 0.7, 0.05, cx - 1.6, 1.85, room.y + 0.05);
    b.box('art', 0.98, 0.58, 0.03, cx - 1.6, 1.85, room.y + 0.08);
  }
}

function fillKitchen(b, add, room, cx, cy, clear) {
  const put = (name, x, z, ry, extra) => {
    if (!clear(x, z)) return;
    add(name, Object.assign({ x: x, z: z, ry: ry || 0 }, extra || {}));
  };
  const top = room.y + 0.62;
  const span = Math.max(1, Math.min(4, room.w - 2));
  for (let i = 0; i < span; i += 1) {
    const x = cx + (i - (span - 1) / 2) * 0.62;
    const name = i === 0 ? 'kitchenSink' : i === 1 ? 'kitchenStove' : 'kitchenCabinet';
    put(name, x, top, 0);
    put('kitchenCabinetUpper', x, room.y + 0.3, 0, { y: 1.55 });
  }
  put('kitchenFridge', room.x + 0.55, room.y + 1.5, Math.PI / 2);
  put('tableCoffee', cx, cy + 1.0, 0, { scale: 1.25 });
  put('chair', cx - 0.8, cy + 1.0, Math.PI / 2);
  put('chair', cx + 0.8, cy + 1.0, -Math.PI / 2);
  put('trashcan', room.x + room.w - 0.5, room.y + 0.5, 0);
}

function fillBathroom(b, add, room, cx, cy, clear) {
  const put = (name, x, z, ry, extra) => {
    if (!clear(x, z)) return;
    add(name, Object.assign({ x: x, z: z, ry: ry || 0 }, extra || {}));
  };
  put('bathtub', cx, room.y + 0.8, 0);
  put('toilet', room.x + 0.65, cy + 0.9, Math.PI / 2);
  put('bathroomSink', room.x + room.w - 0.55, cy + 0.6, -Math.PI / 2);
  put('bathroomMirror', room.x + room.w - 0.22, cy + 0.6, -Math.PI / 2, { y: 1.15 });
  put('bathroomCabinet', room.x + room.w - 0.5, room.y + 0.5, -Math.PI / 2);
}

export function buildHouse(map) {
  const mats = houseMaterials();
  const b = makeBuilder();
  const avoid = [map.hunterSpawn, map.hiderSpawn].filter(Boolean);
  const clear = (x, z) => {
    for (let i = 0; i < avoid.length; i += 1) {
      if (Math.hypot(x - avoid[i].x, z - avoid[i].y) < 2.4) return false;
    }
    return true;
  };
  const boxRaw = b.box;
  b.box = function (key, w, h, d, x, y, z, ry, rx) {
    if (!clear(x, z)) return;
    boxRaw(key, w, h, d, x, y, z, ry, rx);
  };

  const furn = new THREE.Group();
  const doorPts = (map.doors || []).map((d) => ({ x: d.x + 0.5, y: d.y + 0.5 }));
  const nearDoor = (x, z) => doorPts.some((p) => Math.hypot(p.x - x, p.y - z) < 1.0);
  const add = (name, opts) => {
    if (opts && nearDoor(opts.x, opts.z)) return null;
    const p = piece(name, opts);
    if (p) furn.add(p);
    return p;
  };

  const rooms = (map.rooms || []).filter((r) => r.w >= 3 && r.h >= 3);

  // skirting boards and a chair rail run round every room, so a room reads as a
  // room and not as a corridor with furniture in it
  const trim = (room) => {
    for (let y = room.y; y < room.y + room.h; y += 1) {
      for (let x = room.x; x < room.x + room.w; x += 1) {
        if (!map.grid[y] || map.grid[y][x] !== 0) continue;
        const cx = x + 0.5;
        const cz = y + 0.5;
        const up = map.grid[y - 1] && map.grid[y - 1][x] === 1;
        const down = map.grid[y + 1] && map.grid[y + 1][x] === 1;
        const left = map.grid[y][x - 1] === 1;
        const right = map.grid[y][x + 1] === 1;
        if (up) {
          b.box('woodDark', 1, 0.14, 0.045, cx, 0.07, y + 0.028);
          b.box('woodDark', 1, 0.045, 0.05, cx, 1.02, y + 0.03);
        }
        if (down) {
          b.box('woodDark', 1, 0.14, 0.045, cx, 0.07, y + 0.972);
          b.box('woodDark', 1, 0.045, 0.05, cx, 1.02, y + 0.97);
        }
        if (left) {
          b.box('woodDark', 0.045, 0.14, 1, x + 0.028, 0.07, cz);
          b.box('woodDark', 0.05, 0.045, 1, x + 0.03, 1.02, cz);
        }
        if (right) {
          b.box('woodDark', 0.045, 0.14, 1, x + 0.972, 0.07, cz);
          b.box('woodDark', 0.05, 0.045, 1, x + 0.97, 1.02, cz);
        }
      }
    }
  };

  rooms.forEach((room, i) => {
    const c = roomCentre(room);
    const kind = roomKind(room, i);
    if (kind === 'bedroom') fillBedroom(b, add, room, c.x, c.y, clear);
    else if (kind === 'living') fillLiving(b, add, room, c.x, c.y, clear);
    else if (kind === 'kitchen') fillKitchen(b, add, room, c.x, c.y, clear);
    else fillBathroom(b, add, room, c.x, c.y, clear);
    trim(room);
  });

  // door casings, so the opening looks cut into a wall rather than a hole
  const doors = [];
  const baseYaw = (dir) => (dir === 'n' || dir === 's' ? 0 : -Math.PI / 2);
  const openYaw = { n: -1.62, s: 1.62, w: 0.05, e: -3.19 };
  (map.doors || []).forEach((d) => {
    const isX = d.dir === 'n' || d.dir === 's';
    const planeZ = d.dir === 'n' ? d.y : d.y + 1;
    const planeX = d.dir === 'w' ? d.x : d.x + 1;
    const hx = isX ? d.x : planeX;
    const hz = isX ? planeZ : d.y;
    if (isX) {
      b.box('frame', 0.1, 2.16, 0.14, d.x, 1.08, planeZ);
      b.box('frame', 0.1, 2.16, 0.14, d.x + 1, 1.08, planeZ);
      b.box('frame', 1.1, 0.1, 0.14, d.x + 0.5, 2.11, planeZ);
    } else {
      b.box('frame', 0.14, 2.16, 0.1, planeX, 1.08, d.y);
      b.box('frame', 0.14, 2.16, 0.1, planeX, 1.08, d.y + 1);
      b.box('frame', 0.14, 0.1, 1.1, planeX, 2.11, d.y + 0.5);
    }
    const hinge = new THREE.Group();
    hinge.position.set(hx, 0, hz);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.98, 2.04, 0.055), mats.door);
    leaf.position.set(0.49, 1.02, 0);
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    hinge.add(leaf);
    // two raised panels on the leaf, so a door is not a flat slab
    const panelA = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.62, 0.02), mats.doorPanel);
    panelA.position.set(0.31, 1.42, 0.038);
    const panelB = panelA.clone();
    panelB.position.set(0.69, 1.42, 0.038);
    const panelC = panelA.clone();
    panelC.position.set(0.31, 0.62, 0.038);
    const panelD = panelA.clone();
    panelD.position.set(0.69, 0.62, 0.038);
    hinge.add(panelA, panelB, panelC, panelD);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), mats.metal);
    knob.position.set(0.88, 1.02, 0.06);
    hinge.add(knob);
    hinge.rotation.y = baseYaw(d.dir);
    doors.push({ id: d.id, hinge, base: baseYaw(d.dir), open: openYaw[d.dir], t: 0, target: 0 });
  });

  const staticGroup = b.build(mats);

  // windows on the outer wall, every few cells (merged into the static mesh)
  const addWindow = (wx, wy, ry) => {
    if (!map.grid[wy] || map.grid[wy][wx] !== 1) return;
    const cx = wx + 0.5 + (wx === 0 ? 0.03 : wx === map.w - 1 ? -0.03 : 0);
    const cz = wy + 0.5 + (wy === 0 ? 0.03 : wy === map.h - 1 ? -0.03 : 0);
    const along = ry === 0 || ry === Math.PI;
    const put = (key, w, h, d, ox, oy, oz) => {
      const px = along ? cx + ox : cx + oz;
      const pz = along ? cz + oz : cz + ox;
      b.box(key, along ? w : d, h, along ? d : w, px, oy, pz);
    };
    put('glass', 1.1, 0.9, 0.05, 0, 1.65, 0);
    put('frame', 1.26, 0.09, 0.12, 0, 2.12, 0);
    put('frame', 1.26, 0.09, 0.12, 0, 1.18, 0);
    put('frame', 0.09, 1.03, 0.12, -0.6, 1.65, 0);
    put('frame', 0.09, 1.03, 0.12, 0.6, 1.65, 0);
    put('frame', 0.05, 0.9, 0.08, 0, 1.65, 0);
  };

  for (let x = 2; x < map.w - 2; x += 4) {
    addWindow(x, 0, 0);
    addWindow(x, map.h - 1, Math.PI);
  }
  for (let y = 2; y < map.h - 2; y += 4) {
    addWindow(0, y, Math.PI / 2);
    addWindow(map.w - 1, y, -Math.PI / 2);
  }

  const doorGroup = new THREE.Group();
  doors.forEach((d) => doorGroup.add(d.hinge));

  const group = new THREE.Group();
  group.add(staticGroup);
  group.add(doorGroup);
  group.add(furn);

  const byId = new Map();
  doors.forEach((d) => byId.set(d.id, d));

  return {
    group,
    doors,
    setDoors(list) {
      if (!list) return;
      for (let i = 0; i < list.length; i += 1) {
        const d = byId.get(list[i].id);
        if (d) d.target = list[i].open ? 1 : 0;
      }
    },
    update(px, pz, dt) {
      for (let i = 0; i < doors.length; i += 1) {
        const d = doors[i];
        if (Math.abs(d.target - d.t) < 0.001) continue;
        d.t += (d.target - d.t) * Math.min(1, dt * 7.5);
        if (Math.abs(d.target - d.t) < 0.002) d.t = d.target;
        d.hinge.rotation.y = d.base + (d.open - d.base) * d.t;
      }
    }
  };
}
