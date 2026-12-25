/* HUSH 3D - the house.
 * Turns the grid the rules run on into rooms with doors, windows and the
 * furniture that belongs in each one. Static boxes are merged into a handful
 * of draw calls so it stays cheap on a phone.
 */
import * as THREE from '/vendor/three.module.js';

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

function fillBedroom(b, room, cx, cy) {
  const bx = room.x + 1.2;
  const by = room.y + 1.2;
  // bed
  b.box('woodDark', 1.5, 0.3, 2.0, bx + 0.75, 0.22, by + 1.0);
  b.box('linen', 1.42, 0.22, 1.9, bx + 0.75, 0.48, by + 1.0);
  b.box('fabric', 1.42, 0.1, 1.1, bx + 0.75, 0.6, by + 1.35);
  b.box('porcelain', 0.5, 0.14, 0.32, bx + 0.45, 0.62, by + 0.2);
  b.box('porcelain', 0.5, 0.14, 0.32, bx + 1.05, 0.62, by + 0.2);
  // wardrobe
  b.box('wood', 1.1, 2.0, 0.55, cx + 1.4, 1.0, room.y + 0.35);
  b.box('woodDark', 0.02, 1.8, 0.02, cx + 1.4, 1.0, room.y + 0.64);
  b.cyl('metal', 0.02, 0.02, 0.12, 6, cx + 1.2, 1.0, room.y + 0.65, Math.PI / 2);
  // nightstand
  b.box('wood', 0.5, 0.5, 0.45, bx + 1.75, 0.25, by + 0.2);
  b.cyl('metal', 0.09, 0.12, 0.22, 8, bx + 1.75, 0.62, by + 0.2);
  // picture
  b.box('frame', 0.7, 0.9, 0.05, cx - 0.6, 1.7, room.y + 0.04);
  b.box('art', 0.58, 0.78, 0.03, cx - 0.6, 1.7, room.y + 0.07);
}

function fillLiving(b, room, cx, cy) {
  // sofa against the top wall
  const sx = cx - 0.9;
  const sy = room.y + 0.7;
  b.box('fabric', 2.0, 0.42, 0.85, sx + 1.0, 0.34, sy);
  b.box('fabric', 2.0, 0.55, 0.22, sx + 1.0, 0.75, sy - 0.32);
  b.box('fabric', 0.22, 0.55, 0.85, sx - 0.05, 0.6, sy);
  b.box('fabric', 0.22, 0.55, 0.85, sx + 2.05, 0.6, sy);
  b.box('fabricRed', 0.42, 0.42, 0.16, sx + 0.5, 0.66, sy - 0.15);
  b.box('fabricRed', 0.42, 0.42, 0.16, sx + 1.45, 0.66, sy - 0.15);
  // coffee table
  b.box('wood', 1.2, 0.08, 0.6, cx + 0.3, 0.42, cy + 1.2);
  b.box('woodDark', 0.08, 0.42, 0.08, cx - 0.2, 0.21, cy + 0.95);
  b.box('woodDark', 0.08, 0.42, 0.08, cx + 0.8, 0.21, cy + 0.95);
  b.box('woodDark', 0.08, 0.42, 0.08, cx - 0.2, 0.21, cy + 1.45);
  b.box('woodDark', 0.08, 0.42, 0.08, cx + 0.8, 0.21, cy + 1.45);
  // armchair
  b.box('fabric', 0.85, 0.42, 0.85, cx + 1.7, 0.34, cy + 0.9);
  b.box('fabric', 0.85, 0.6, 0.2, cx + 1.7, 0.72, cy + 0.5);
  // rug
  b.box('fabricRed', 2.2, 0.02, 1.5, cx + 0.3, 0.012, cy + 1.1);
  // tv on a stand
  b.box('woodDark', 1.3, 0.45, 0.4, cx + 0.3, 0.24, room.y + 0.4);
  b.box('dark', 1.1, 0.62, 0.06, cx + 0.3, 1.0, room.y + 0.3);
  // floor lamp
  b.cyl('metal', 0.02, 0.02, 1.5, 6, room.x + 0.6, 0.75, cy + 0.6);
  b.cyl('fabric', 0.18, 0.24, 0.3, 10, room.x + 0.6, 1.6, cy + 0.6);
  // bookshelf
  b.box('wood', 0.4, 1.9, 1.2, room.x + room.w - 0.4, 0.95, cy + 0.4);
  for (let i = 0; i < 4; i += 1) {
    b.box('woodDark', 0.36, 0.03, 1.15, room.x + room.w - 0.4, 0.3 + i * 0.45, cy + 0.4);
  }
}

function fillKitchen(b, room, cx, cy) {
  const top = room.y + 0.55;
  b.box('wood', Math.max(2.2, room.w - 1.4), 0.9, 0.6, cx, 0.45, top);
  b.box('stone', Math.max(2.2, room.w - 1.4), 0.06, 0.64, cx, 0.93, top);
  b.box('metal', 0.5, 0.1, 0.4, cx - 0.7, 0.97, top);
  b.cyl('metal', 0.02, 0.02, 0.22, 6, cx - 0.7, 1.1, top - 0.2);
  // upper cabinets
  b.box('wood', Math.max(2.0, room.w - 2.0), 0.7, 0.35, cx, 1.95, room.y + 0.35);
  // fridge
  b.box('metal', 0.7, 1.9, 0.65, room.x + 0.75, 0.95, room.y + 0.65);
  b.box('dark', 0.03, 1.6, 0.03, room.x + 1.1, 1.0, room.y + 0.99);
  // table and chairs
  b.box('wood', 1.1, 0.07, 0.8, cx + 0.2, 0.74, cy + 1.3);
  b.box('woodDark', 0.07, 0.74, 0.07, cx - 0.25, 0.37, cy + 0.95);
  b.box('woodDark', 0.07, 0.74, 0.07, cx + 0.65, 0.37, cy + 0.95);
  b.box('woodDark', 0.07, 0.74, 0.07, cx - 0.25, 0.37, cy + 1.65);
  b.box('woodDark', 0.07, 0.74, 0.07, cx + 0.65, 0.37, cy + 1.65);
  [0, 1].forEach((i) => {
    const off = i === 0 ? -0.85 : 0.85;
    b.box('wood', 0.42, 0.05, 0.42, cx + 0.2 + off, 0.45, cy + 1.3);
    b.box('wood', 0.42, 0.55, 0.05, cx + 0.2 + off, 0.72, cy + 1.3 + (i === 0 ? -0.19 : 0.19));
    b.box('woodDark', 0.05, 0.45, 0.05, cx + 0.2 + off - 0.16, 0.22, cy + 1.3 - 0.16);
    b.box('woodDark', 0.05, 0.45, 0.05, cx + 0.2 + off + 0.16, 0.22, cy + 1.3 - 0.16);
    b.box('woodDark', 0.05, 0.45, 0.05, cx + 0.2 + off - 0.16, 0.22, cy + 1.3 + 0.16);
    b.box('woodDark', 0.05, 0.45, 0.05, cx + 0.2 + off + 0.16, 0.22, cy + 1.3 + 0.16);
  });
}

function fillBathroom(b, room, cx, cy) {
  // bathtub
  b.box('porcelain', 1.7, 0.55, 0.75, cx, 0.28, room.y + 0.75);
  b.box('dark', 1.5, 0.12, 0.55, cx, 0.5, room.y + 0.75);
  // toilet
  b.box('porcelain', 0.42, 0.4, 0.55, room.x + 0.8, 0.2, cy + 1.0);
  b.box('porcelain', 0.42, 0.5, 0.2, room.x + 0.8, 0.55, cy + 0.78);
  b.cyl('porcelain', 0.2, 0.22, 0.1, 12, room.x + 0.8, 0.42, cy + 1.0);
  // sink
  b.cyl('porcelain', 0.12, 0.1, 0.7, 10, room.x + room.w - 0.7, 0.35, cy + 0.6);
  b.box('porcelain', 0.5, 0.14, 0.4, room.x + room.w - 0.7, 0.74, cy + 0.6);
  b.cyl('metal', 0.015, 0.015, 0.18, 6, room.x + room.w - 0.7, 0.86, cy + 0.45);
  // mirror
  b.box('frame', 0.55, 0.7, 0.04, room.x + room.w - 0.7, 1.55, room.y + 0.06);
  b.box('glass', 0.46, 0.6, 0.02, room.x + room.w - 0.7, 1.55, room.y + 0.09);
}

export function buildHouse(map) {
  const mats = houseMaterials();
  const b = makeBuilder();
  const avoid = [map.hunterSpawn, map.hiderSpawn].filter(Boolean);
  const clear = (x, z) => {
    for (let i = 0; i < avoid.length; i += 1) {
      if (Math.hypot(x - avoid[i].x, z - avoid[i].y) < 2.6) return false;
    }
    return true;
  };
  const boxRaw = b.box;
  b.box = function (key, w, h, d, x, y, z, ry, rx) {
    if (!clear(x, z)) return;
    boxRaw(key, w, h, d, x, y, z, ry, rx);
  };
  const doors = [];

  const rooms = (map.rooms || []).filter((r) => r.w >= 3 && r.h >= 3);
  rooms.forEach((room, i) => {
    const c = roomCentre(room);
    const kind = roomKind(room, i);
    if (kind === 'bedroom') fillBedroom(b, room, c.x, c.y);
    else if (kind === 'living') fillLiving(b, room, c.x, c.y);
    else if (kind === 'kitchen') fillKitchen(b, room, c.x, c.y);
    else fillBathroom(b, room, c.x, c.y);
  });

  const staticGroup = b.build(mats);

  // doors: every floor cell on a room edge that leads out is a doorway
  const doorMat = mats.wood;
  const frameMat = mats.frame;
  const doorGroup = new THREE.Group();
  const seen = new Set();
  rooms.forEach((room) => {
    const cells = [];
    for (let x = room.x; x < room.x + room.w; x += 1) {
      cells.push([x, room.y - 1]);
      cells.push([x, room.y + room.h]);
    }
    for (let y = room.y; y < room.y + room.h; y += 1) {
      cells.push([room.x - 1, y]);
      cells.push([room.x + room.w, y]);
    }
    cells.forEach(([x, y]) => {
      if (!map.grid[y] || map.grid[y][x] !== 0) return;
      // an opening only counts if the cell just outside the room is also open
      const inside = (
        (x >= room.x && x < room.x + room.w && (y === room.y - 1 || y === room.y + room.h)) ||
        (y >= room.y && y < room.y + room.h && (x === room.x - 1 || x === room.x + room.w))
      );
      if (!inside) return;
      const key = x + ':' + y;
      if (seen.has(key)) return;
      seen.add(key);
      const pivot = new THREE.Group();
      pivot.position.set(x + 0.5, 0, y + 0.5);
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.92, 2.05, 0.06), doorMat);
      leaf.position.set(0.46, 1.02, 0);
      leaf.castShadow = true;
      leaf.receiveShadow = true;
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), mats.metal);
      knob.position.set(0.84, 1.0, 0.05);
      pivot.add(leaf);
      pivot.add(knob);
      const hinge = new THREE.Group();
      hinge.add(pivot);
      doorGroup.add(hinge);
      doors.push({ hinge, x: x + 0.5, y: y + 0.5, open: 0, angle: Math.random() > 0.5 ? 1 : -1 });
      // frame posts
      const post1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.15, 0.08), frameMat);
      post1.position.set(x + 0.5 - 0.5, 1.07, y + 0.5);
      const post2 = post1.clone();
      post2.position.x = x + 0.5 + 0.5;
      doorGroup.add(post1);
      doorGroup.add(post2);
    });
  });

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

  const group = new THREE.Group();
  group.add(staticGroup);
  group.add(doorGroup);

  return {
    group,
    doors,
    update(px, pz, dt) {
      for (let i = 0; i < doors.length; i += 1) {
        const d = doors[i];
        const near = Math.hypot(px - d.x, pz - d.y) < 3.4;
        const target = near ? 1 : 0;
        d.open += (target - d.open) * Math.min(1, dt * 4.5);
        d.hinge.rotation.y = d.open * d.angle * 1.45;
      }
    }
  };
}
