/* HUSH 3D - first person scene.
 * Low poly rooms built from the same grid the rules run on, one flashlight,
 * one shadow map, fog for draw distance. Everything is generated at boot, so
 * there are no asset downloads.
 */
import * as THREE from '/vendor/three.module.js';
import { buildHouse } from '/house.js';
import { buildHumanoid } from '/humanoid.js';
import { ColladaLoader } from '/vendor/loaders/ColladaLoader.js';
import { preloadFurniture, furnitureReady } from '/furniture.js';
import { clone as cloneSkeleton } from '/vendor/utils/SkeletonUtils.js';

const CHAR_URL = '/models/aj/Walking.dae';
const IDLE_URL = '/models/aj/Idle.dae';
let charProto = null;
let charClips = [];
let idleClip = null;
let charScale = 1;
let charFootY = 0;
let charLoading = false;
let idleLoading = false;

const WALL_H = 2.7;
const EYE = 1.62;
const TEX = 512;

let renderer = null;
let scene = null;
let camera = null;
let torch = null;
let dust = null;
let levelRoot = null;
let house = null;
let currentLevelId = 0;
let currentMap = null;
let ready = false;
let yaw = 0;
let pitch = 0;
let posX = 0;
let posZ = 0;
let bobPhase = 0;
let moving = 0;
let lastNow = 0;
let aimedKey = '';
let arms = null;
let figure = null;
let figures = {};
let figureMats = null;
let figureState = { x: 0, z: 0, angle: 0, has: false, id: null };
let walkPhase = 0;

function buildArms() {
  const g = new THREE.Group();
  // Unlit materials: the torch is the only light and it sits at the eye, so a
  // lit material would make the hands glow. Two tones fake the shading.
  const glove = new THREE.MeshBasicMaterial({ color: 0x2a2521 });
  const gloveDark = new THREE.MeshBasicMaterial({ color: 0x1b1815 });
  const sleeve = new THREE.MeshBasicMaterial({ color: 0x1f2126 });
  const sleeveLit = new THREE.MeshBasicMaterial({ color: 0x2a2d33 });
  const metal = new THREE.MeshBasicMaterial({ color: 0x191b1f });
  const metalLit = new THREE.MeshBasicMaterial({ color: 0x33373d });
  const lens = new THREE.MeshBasicMaterial({ color: 0xfff2d2 });

  const seg = (r1, r2, len, mat, radial) =>
    new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, len, radial || 10), mat);
  const ball = (r, mat) => new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), mat);

  // forearm coming up from the bottom right corner
  const arm = seg(0.033, 0.028, 0.34, sleeve, 12);
  arm.position.set(0.245, -0.45, -0.6);
  arm.rotation.set(0.18, 0.1, -0.12);
  g.add(arm);

  const cuff = seg(0.029, 0.029, 0.03, sleeveLit, 12);
  cuff.position.set(0.222, -0.33, -0.59);
  cuff.rotation.set(0.22, 0.1, -0.12);
  g.add(cuff);

  // wrist and palm of a gloved hand
  const wrist = seg(0.024, 0.024, 0.05, gloveDark, 10);
  wrist.position.set(0.207, -0.293, -0.578);
  wrist.rotation.set(0.3, 0.1, -0.1);
  g.add(wrist);

  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.05, 0.086), glove);
  palm.position.set(0.176, -0.258, -0.556);
  palm.rotation.set(-0.22, 0.14, 0.16);
  g.add(palm);

  // four fingers curling round the barrel
  for (let i = 0; i < 4; i += 1) {
    const f = seg(0.0095, 0.0088, 0.05, i % 2 ? gloveDark : glove, 8);
    f.position.set(0.142 - i * 0.001, -0.234 - i * 0.0115, -0.594 + i * 0.002);
    f.rotation.set(1.42, 0.1, 0.06);
    g.add(f);
    const tip = ball(0.009, gloveDark);
    tip.position.set(0.131, -0.247 - i * 0.0115, -0.589 + i * 0.002);
    g.add(tip);
  }

  // thumb over the barrel
  const thumb = seg(0.0105, 0.0095, 0.052, glove, 8);
  thumb.position.set(0.2, -0.232, -0.602);
  thumb.rotation.set(1.32, 0.1, -0.5);
  g.add(thumb);

  // torch barrel, head and lens
  const barrel = seg(0.021, 0.023, 0.17, metal, 12);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0.158, -0.248, -0.665);
  g.add(barrel);

  const ring = seg(0.026, 0.026, 0.016, metalLit, 12);
  ring.rotation.x = Math.PI / 2;
  ring.position.set(0.158, -0.248, -0.745);
  g.add(ring);

  const head = seg(0.033, 0.027, 0.05, metal, 14);
  head.rotation.x = Math.PI / 2;
  head.position.set(0.158, -0.248, -0.775);
  g.add(head);

  const bezel = seg(0.035, 0.035, 0.007, metalLit, 14);
  bezel.rotation.x = Math.PI / 2;
  bezel.position.set(0.158, -0.248, -0.801);
  g.add(bezel);

  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.029, 16), lens);
  glass.position.set(0.158, -0.248, -0.806);
  glass.rotation.y = Math.PI;
  g.add(glass);

  g.position.set(0, -0.02, 0);
  camera.add(g);
  arms = g;
}

function buildFigures() {
  figures = {};
  Object.keys(CHARACTER_PALETTE).forEach((id) => {
    const h = buildHumanoid(CHARACTER_PALETTE[id]);
    h.group.visible = false;
    scene.add(h.group);
    figures[id] = h;
  });
  loadRigged();
}

function loadRigged() {
  if (charProto) { applyRigged(); return; }
  if (charLoading) return;
  charLoading = true;
  const loader = new ColladaLoader();
  loader.load(CHAR_URL, (collada) => {
    charProto = collada.scene;
    charClips = collada.animations || [];
    charLoading = false;
    applyRigged();
    loadIdle();
  }, undefined, () => { charLoading = false; });
}

function loadIdle() {
  if (idleClip || idleLoading) return;
  idleLoading = true;
  const loader = new ColladaLoader();
  loader.load(IDLE_URL, (collada) => {
    idleClip = (collada.animations && collada.animations[0]) || null;
    idleLoading = false;
    if (!idleClip) return;
    Object.keys(figures || {}).forEach((id) => {
      const fig = figures[id];
      if (!fig || !fig.rigged || !fig.mixer) return;
      fig.idle = fig.mixer.clipAction(idleClip);
      fig.idle.play();
      fig.idle.setEffectiveWeight(1);
      if (fig.walk) fig.walk.setEffectiveWeight(0);
    });
  }, undefined, () => { idleLoading = false; });
}

function applyRigged() {
  if (!charProto || !scene) return;
  Object.keys(figures).forEach((id) => {
    const old = figures[id];
    if (old && old.group) scene.remove(old.group);
    const root = cloneSkeleton(charProto);
    root.visible = false;
    root.scale.setScalar(0.0097);
    root.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
        if (o.material) { o.material = o.material.clone(); }
      }
    });
    const mixer = new THREE.AnimationMixer(root);
    const byName = {};
    charClips.forEach((c) => { byName[c.name] = c; });
    const pick = (want) => {
      const key = Object.keys(byName).find((n) => n.toLowerCase() === want);
      return key ? byName[key] : null;
    };
    const idleSrc = idleClip || charClips[0] || null;
    const walkSrc = charClips[0] || idleSrc;
    const idle = idleSrc ? mixer.clipAction(idleSrc) : null;
    const walk = walkSrc ? mixer.clipAction(walkSrc) : null;
    if (idle) { idle.play(); idle.setEffectiveWeight(1); }
    if (walk) { walk.play(); walk.setEffectiveWeight(0); }
    scene.add(root);
    figures[id] = { group: root, mixer, idle, walk, rigged: true, update: () => {} };
  });
}

function buildFigure() {
  const coat = new THREE.MeshLambertMaterial({ color: 0x3a3a44 });
  const skin = new THREE.MeshLambertMaterial({ color: 0x8a6150 });
  const dark = new THREE.MeshLambertMaterial({ color: 0x0e0e12 });
  figureMats = { coat, skin, dark };

  const group = new THREE.Group();
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.6, 0.24), coat);
  torso.position.y = 1.06;
  group.add(torso);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.24, 0.21), skin);
  head.position.y = 1.5;
  group.add(head);

  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.225, 0.11, 0.225), dark);
  hair.position.y = 1.6;
  group.add(hair);

  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.5, 0.12), coat);
  armL.position.set(-0.26, 1.04, 0);
  group.add(armL);

  const armR = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.5, 0.12), coat);
  armR.position.set(0.26, 1.04, 0);
  group.add(armR);

  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.74, 0.16), dark);
  legL.position.set(-0.1, 0.37, 0);
  group.add(legL);

  const legR = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.74, 0.16), dark);
  legR.position.set(0.1, 0.37, 0);
  group.add(legR);

  group.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  group.visible = false;
  scene.add(group);
  figure = { group, armL, armR, legL, legR, x: 0, z: 0, angle: 0, has: false };
}

function openRun(map, x, y, dx, dy) {
  let n = 0;
  for (let i = 1; i < 12; i += 1) {
    const nx = x + dx * i;
    const ny = y + dy * i;
    if (!map.grid[ny] || map.grid[ny][nx] !== 0) break;
    n += 1;
  }
  return n;
}

function aimAtOpen(map, x, y) {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  const dirs = [
    { dx: 0, dy: -1, yaw: 0 },
    { dx: 1, dy: 0, yaw: -Math.PI / 2 },
    { dx: 0, dy: 1, yaw: Math.PI },
    { dx: -1, dy: 0, yaw: Math.PI / 2 }
  ];
  let best = dirs[0];
  let bestRun = -1;
  for (let i = 0; i < dirs.length; i += 1) {
    const run = openRun(map, cx, cy, dirs[i].dx, dirs[i].dy) + Math.random() * 0.8;
    if (run > bestRun) {
      bestRun = run;
      best = dirs[i];
    }
  }
  yaw = best.yaw;
  pitch = -0.06;
}

const cam = { angle: 0 };

const CHARACTER_PALETTE = {
  hoodie: { coat: 0x2b2e38, accent: 0x15161b, trousers: 0x33363f, hair: '#141010', skin: 0x9a6f57 },
  coat: { coat: 0x4a4438, accent: 0x211d17, trousers: 0x3b3934, hair: '#1a1410', skin: 0x8d6450 },
  scrubs: { coat: 0x9aa7a1, accent: 0x5d6b66, trousers: 0x76847f, hair: '#241a14', skin: 0xa87a60 },
  dress: { coat: 0x7c1c28, accent: 0x34070d, trousers: 0x3a1a20, hair: '#2a1414', skin: 0xa87a62 }
};

function paletteFor(id) {
  return CHARACTER_PALETTE[id] || CHARACTER_PALETTE.hoodie;
}

// ---------------------------------------------------------------- textures

function canvasTex(draw, repeat) {
  const c = document.createElement('canvas');
  c.width = TEX;
  c.height = TEX;
  draw(c.getContext('2d'), TEX);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  if (repeat) tex.repeat.set(repeat, repeat);
  return tex;
}

function grime(g, size) {
  const grad = g.createLinearGradient(0, size * 0.5, 0, size);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.55)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
}

function drawWallpaper(g, size) {
  g.fillStyle = '#2b2229';
  g.fillRect(0, 0, size, size);
  for (let x = 0; x < size; x += 16) {
    g.fillStyle = (x / 16) % 2 === 0 ? '#332932' : '#241c24';
    g.fillRect(x, 0, 8, size);
  }
  for (let y = 0; y < size; y += 32) {
    for (let x = 0; x < size; x += 32) {
      g.fillStyle = 'rgba(150,110,125,0.12)';
      g.beginPath();
      g.arc(x + 16, y + 16, 5, 0, 6.283);
      g.fill();
      g.fillStyle = 'rgba(12,8,12,0.55)';
      g.beginPath();
      g.arc(x + 16, y + 16, 2, 0, 6.283);
      g.fill();
    }
  }
  for (let i = 0; i < 320; i += 1) {
    g.fillStyle = Math.random() > 0.5 ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.03)';
    g.fillRect(Math.random() * size, Math.random() * size, 1 + Math.random() * 5, 1 + Math.random() * 5);
  }
  grime(g, size);
}

function drawConcrete(g, size) {
  g.fillStyle = '#22222a';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i += 1) {
    const v = Math.random();
    g.fillStyle = v > 0.5 ? 'rgba(70,70,82,0.25)' : 'rgba(6,6,10,0.3)';
    g.fillRect(Math.random() * size, Math.random() * size, 1 + Math.random() * 6, 1 + Math.random() * 6);
  }
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  for (let i = 0; i < 3; i += 1) {
    g.beginPath();
    let x = Math.random() * size;
    g.moveTo(x, 0);
    for (let y = 0; y < size; y += 24) {
      x += (Math.random() - 0.5) * 18;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  grime(g, size);
}

function drawTiles(g, size) {
  g.fillStyle = '#1b1f22';
  g.fillRect(0, 0, size, size);
  const t = 32;
  for (let y = 0; y < size; y += t) {
    for (let x = 0; x < size; x += t) {
      const v = 0.8 + Math.random() * 0.4;
      g.fillStyle = 'rgba(' + Math.round(52 * v) + ',' + Math.round(60 * v) + ',' + Math.round(62 * v) + ',1)';
      g.fillRect(x + 2, y + 2, t - 4, t - 4);
      g.fillStyle = 'rgba(160,190,190,0.05)';
      g.fillRect(x + 2, y + 2, t - 4, 2);
    }
  }
  grime(g, size);
}

function drawBoards(g, size) {
  g.fillStyle = '#1d1710';
  g.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 32) {
    const tone = 0.8 + Math.random() * 0.5;
    g.fillStyle = 'rgba(' + Math.round(58 * tone) + ',' + Math.round(44 * tone) + ',' + Math.round(30 * tone) + ',1)';
    g.fillRect(0, y + 2, size, 28);
    g.fillStyle = 'rgba(0,0,0,0.55)';
    g.fillRect(0, y, size, 2);
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.fillRect(Math.random() * size, y, 2, 32);
    for (let i = 0; i < 6; i += 1) {
      g.fillStyle = 'rgba(0,0,0,0.12)';
      g.fillRect(Math.random() * size, y + 4 + Math.random() * 22, 20 + Math.random() * 60, 1);
    }
  }
}

function drawCeiling(g, size) {
  g.fillStyle = '#141519';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 400; i += 1) {
    g.fillStyle = Math.random() > 0.5 ? 'rgba(40,42,50,0.35)' : 'rgba(0,0,0,0.35)';
    g.fillRect(Math.random() * size, Math.random() * size, 2 + Math.random() * 8, 2 + Math.random() * 8);
  }
}

let TEXSET = null;

function buildTextures() {
  TEXSET = {
    wallpaper: canvasTex(drawWallpaper, 1),
    concrete: canvasTex(drawConcrete, 1),
    tiles: canvasTex(drawTiles, 1),
    boards: canvasTex(drawBoards, 1),
    ceiling: canvasTex(drawCeiling, 1)
  };
}

// ---------------------------------------------------------------- geometry

function pushQuad(out, a, b, c, d, normal, uScale, vScale) {
  const base = out.pos.length / 3;
  out.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
  out.nor.push(normal[0], normal[1], normal[2], normal[0], normal[1], normal[2], normal[0], normal[1], normal[2], normal[0], normal[1], normal[2]);
  const us = uScale || 1;
  const vs = vScale || 1;
  out.uv.push(0, 0, us, 0, us, vs, 0, vs);
  out.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
}

function buildWalls(map, material) {
  const out = { pos: [], nor: [], uv: [], idx: [] };
  const H = WALL_H;
  for (let y = 0; y < map.h; y += 1) {
    for (let x = 0; x < map.w; x += 1) {
      if (map.grid[y][x] !== 1) continue;
      const open = (dx, dy) => {
        const nx = x + dx;
        const ny = y + dy;
        return ny >= 0 && ny < map.h && nx >= 0 && nx < map.w && map.grid[ny][nx] === 0;
      };
      if (open(0, -1)) pushQuad(out, [x, 0, y], [x + 1, 0, y], [x + 1, H, y], [x, H, y], [0, 0, -1], 2, 4);
      if (open(0, 1)) pushQuad(out, [x + 1, 0, y + 1], [x, 0, y + 1], [x, H, y + 1], [x + 1, H, y + 1], [0, 0, 1], 2, 4);
      if (open(-1, 0)) pushQuad(out, [x, 0, y + 1], [x, 0, y], [x, H, y], [x, H, y + 1], [-1, 0, 0], 2, 4);
      if (open(1, 0)) pushQuad(out, [x + 1, 0, y], [x + 1, 0, y + 1], [x + 1, H, y + 1], [x + 1, H, y], [1, 0, 0], 2, 4);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(out.nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
  geo.setIndex(out.idx);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function hashSpot(spot) {
  let h = 0;
  const s = String(spot.id || spot.x + ':' + spot.y);
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) % 9973;
  return h / 9973;
}

function box(w, h, d, material, x, y, z, ry) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  if (ry) mesh.rotation.y = ry;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function buildProp(spot, mats) {
  const g = new THREE.Group();
  const h = hashSpot(spot);
  const ry = h * Math.PI * 2;
  switch (spot.kind) {
    case 'locker':
      g.add(box(0.72, 1.95, 0.42, mats.metal, 0, 0.975, 0));
      g.add(box(0.03, 1.9, 0.03, mats.dark, 0, 0.98, 0.21));
      g.add(box(0.16, 0.03, 0.03, mats.brass, 0.18, 1.05, 0.22));
      break;
    case 'cupboard':
      g.add(box(0.95, 1.75, 0.45, mats.wood, 0, 0.875, 0));
      g.add(box(0.02, 1.6, 0.02, mats.dark, 0, 0.88, 0.23));
      g.add(box(0.06, 0.06, 0.06, mats.brass, 0.1, 1.0, 0.24));
      break;
    case 'table':
      g.add(box(1.1, 0.07, 0.75, mats.wood, 0, 0.76, 0));
      g.add(box(0.08, 0.76, 0.08, mats.woodDark, -0.46, 0.38, -0.3));
      g.add(box(0.08, 0.76, 0.08, mats.woodDark, 0.46, 0.38, -0.3));
      g.add(box(0.08, 0.76, 0.08, mats.woodDark, -0.46, 0.38, 0.3));
      g.add(box(0.08, 0.76, 0.08, mats.woodDark, 0.46, 0.38, 0.3));
      break;
    case 'curtain':
      g.add(box(1.15, 2.3, 0.06, mats.fabric, 0, 1.18, 0));
      g.add(box(1.2, 0.05, 0.05, mats.metal, 0, 2.32, 0));
      break;
    case 'bed':
      g.add(box(1.05, 0.28, 1.95, mats.woodDark, 0, 0.18, 0));
      g.add(box(1.0, 0.2, 1.85, mats.fabric, 0, 0.4, 0));
      g.add(box(0.95, 0.12, 0.4, mats.linen, 0, 0.52, -0.62));
      break;
    case 'door':
      // an open door standing against the wall, so the doorway stays walkable
      g.add(box(0.9, 2.1, 0.06, mats.wood, -0.42, 1.05, 0, 1.45));
      g.add(box(0.04, 0.04, 0.04, mats.brass, -0.05, 1.0, 0.06));
      break;
    default:
      g.add(box(0.6, 0.6, 0.6, mats.woodDark, 0, 0.3, 0));
  }
  g.rotation.y = ry;
  return g;
}

function disposeLevel() {
  if (!levelRoot) return;
  scene.remove(levelRoot);
  levelRoot.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
  });
  levelRoot = null;
}

function buildLevel(map) {
  disposeLevel();
  levelRoot = new THREE.Group();
  const id = map.id || 1;
  const wallTex = id === 3 ? TEXSET.tiles : id === 2 ? TEXSET.concrete : TEXSET.wallpaper;
  const floorTex = id === 3 ? TEXSET.tiles : id === 2 ? TEXSET.concrete : TEXSET.boards;

  const wallMat = new THREE.MeshLambertMaterial({ map: wallTex.clone(), color: 0xbfbfbf });
  wallMat.map.wrapS = THREE.RepeatWrapping;
  wallMat.map.wrapT = THREE.RepeatWrapping;
  wallMat.map.needsUpdate = true;

  const floorMat = new THREE.MeshLambertMaterial({ map: floorTex.clone(), color: 0x9a9a9a });
  floorMat.map.wrapS = THREE.RepeatWrapping;
  floorMat.map.wrapT = THREE.RepeatWrapping;
  floorMat.map.repeat.set(map.w, map.h);
  floorMat.map.needsUpdate = true;

  const ceilMat = new THREE.MeshLambertMaterial({ map: TEXSET.ceiling.clone(), color: 0x555560 });
  ceilMat.map.wrapS = THREE.RepeatWrapping;
  ceilMat.map.wrapT = THREE.RepeatWrapping;
  ceilMat.map.repeat.set(map.w / 2, map.h / 2);
  ceilMat.map.needsUpdate = true;

  const walls = buildWalls(map, wallMat);
  levelRoot.add(walls);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(map.w, map.h), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(map.w / 2, 0, map.h / 2);
  floor.receiveShadow = true;
  levelRoot.add(floor);

  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(map.w, map.h), ceilMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(map.w / 2, WALL_H, map.h / 2);
  levelRoot.add(ceil);

  const mats = {
    metal: new THREE.MeshStandardMaterial({ color: 0x5c666e, roughness: 0.55, metalness: 0.65 }),
    dark: new THREE.MeshLambertMaterial({ color: 0x14161a }),
    brass: new THREE.MeshStandardMaterial({ color: 0xb99a5a, roughness: 0.4, metalness: 0.8 }),
    wood: new THREE.MeshLambertMaterial({ color: 0x4a3623 }),
    woodDark: new THREE.MeshLambertMaterial({ color: 0x2b1f14 }),
    fabric: new THREE.MeshLambertMaterial({ color: 0x3a2030 }),
    linen: new THREE.MeshLambertMaterial({ color: 0x6a6470 })
  };

  (map.spots || []).forEach((spot) => {
    const prop = buildProp(spot, mats);
    prop.position.set(spot.x + 0.5, 0, spot.y + 0.5);
    levelRoot.add(prop);
  });

  house = buildHouse(map);
  levelRoot.add(house.group);

  scene.add(levelRoot);
  currentLevelId = id;
}

// ---------------------------------------------------------------- boot

function init(canvas) {
  if (ready) return;
  buildTextures();
  renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x020206);
  scene.fog = new THREE.FogExp2(0x020206, 0.062);

  camera = new THREE.PerspectiveCamera(80, 1, 0.05, 46);
  camera.rotation.order = 'YXZ';

  torch = new THREE.SpotLight(0xffd2a0, 18, 20, 0.72, 0.55, 1.45);
  torch.castShadow = true;
  torch.shadow.mapSize.set(1024, 1024);
  torch.shadow.camera.near = 0.3;
  torch.shadow.camera.far = 18;
  torch.shadow.bias = -0.0022;
  torch.shadow.radius = 2;
  torch.position.set(0.12, -0.08, 0);
  torch.target.position.set(0, 0, -1);
  camera.add(torch);
  camera.add(torch.target);

  const ambient = new THREE.AmbientLight(0x121a26, 2.2);
  const fill = new THREE.PointLight(0xffcfa0, 3.4, 5.5, 1.6);
  fill.position.set(0, -0.1, -0.2);
  camera.add(fill);
  scene.add(ambient);
  scene.add(camera);

  const dustGeo = new THREE.BufferGeometry();
  const dustPos = new Float32Array(360 * 3);
  for (let i = 0; i < dustPos.length; i += 3) {
    dustPos[i] = (Math.random() - 0.5) * 8;
    dustPos[i + 1] = Math.random() * 2.4;
    dustPos[i + 2] = (Math.random() - 0.5) * 8;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xffd9b0, size: 0.014, transparent: true, opacity: 0.35, depthWrite: false }));
  scene.add(dust);

  buildArms();
  buildFigures();

  // real furniture arrives a moment later; rebuild the room when it does
  preloadFurniture().then(() => {
    if (currentMap && levelRoot) buildLevel(currentMap);
  });

  ready = true;
}

function resize(canvas) {
  if (!renderer) return;
  const w = canvas.clientWidth || window.innerWidth;
  const h = canvas.clientHeight || window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

export function look(dx, dy) {
  yaw -= dx * 0.0032;
  pitch -= dy * 0.0026;
  if (pitch > 0.62) pitch = 0.62;
  if (pitch < -0.62) pitch = -0.62;
}

export function setYaw(v) {
  yaw = v;
}

export function heading() {
  return yaw;
}

export function render(snap, map, role, input, now) {
  if (snap && window.__forceOpponent) {
    const f = window.__forceOpponent;
    snap = Object.assign({}, snap, {
      opponent: { x: f.x, y: f.z },
      opponentVisible: true,
      opponentCharacter: f.id || 'hoodie',
      hidden: false
    });
  }
  const canvas = document.getElementById('board');
  if (!canvas) return;
  if (!ready) init(canvas);
  resize(canvas);
  if (!snap || !snap.self || !map) return;
  if (currentLevelId !== (map.id || 1) || !levelRoot) {
    buildLevel(map);
    currentMap = map;
  }

  const aimKey = String(map.id) + ':' + snap.self.x.toFixed(1) + ':' + snap.self.y.toFixed(1);
  if (aimedKey !== aimKey && !snap.hidden) {
    aimedKey = aimKey;
    if (!lastNow) aimAtOpen(map, snap.self.x, snap.self.y);
  }

  const dt = lastNow ? Math.min(0.06, (now - lastNow) / 1000) : 0.016;
  lastNow = now;

  const k = Math.min(1, dt * 14);
  posX += (snap.self.x - posX) * k;
  posZ += (snap.self.y - posZ) * k;
  if (window.__forcePos) { posX = window.__forcePos.x; posZ = window.__forcePos.y; }

  const mag = Math.hypot(input.x, input.y);
  moving = mag > 0.2 ? mag : 0;
  bobPhase += dt * (moving ? 9 : 1.2);
  const bob = Math.sin(bobPhase) * (moving ? 0.022 : 0.005);

  camera.position.set(posX, EYE + bob, posZ);
  camera.rotation.set(pitch, yaw, 0);

  const flicker = 0.9 + 0.07 * Math.sin(now * 0.011) + 0.04 * Math.sin(now * 0.037 + 1.7);
  const hidden = snap.hidden ? 0.28 : 1;
  torch.intensity = 18 * flicker * hidden;
  torch.distance = role === 'hunter' ? 18 : 15;

  if (arms) {
    arms.position.y = Math.sin(bobPhase) * 0.012;
    arms.rotation.z = Math.sin(bobPhase * 0.5) * 0.012;
    arms.visible = !snap.hidden;
  }

  if (house) {
    if (snap.doors) house.setDoors(snap.doors);
    house.update(posX, posZ, dt);
  }

  if (figures && Object.keys(figures).length) {
    const op = snap.opponent;
    const activeId = snap.opponentCharacter || 'hoodie';
    Object.keys(figures).forEach((id) => { figures[id].group.visible = false; });
    const fig = figures[activeId] || figures.hoodie;
    if (op && snap.opponentVisible && fig) {
      if (!figureState.has || figureState.id !== activeId) {
        figureState.x = op.x;
        figureState.z = op.y;
        figureState.has = true;
        figureState.id = activeId;
      }
      const dx = op.x - figureState.x;
      const dz = op.y - figureState.z;
      figureState.x += dx * 0.25;
      figureState.z += dz * 0.25;
      const speed = Math.hypot(dx, dz) / Math.max(dt, 0.001);
      if (Math.hypot(dx, dz) > 0.012) figureState.angle = Math.atan2(dx, dz);
      fig.group.visible = true;
      fig.group.position.set(figureState.x, 0, figureState.z);
      fig.group.rotation.y = figureState.angle;
      if (fig.rigged && fig.mixer) {
        const w = Math.min(1, Math.max(0, (speed - 0.2) / 1.2));
        if (fig.walk) fig.walk.setEffectiveWeight(w);
        if (fig.idle) fig.idle.setEffectiveWeight(1 - w);
        if (fig.walk) fig.walk.timeScale = Math.min(1.8, Math.max(0.6, speed / 1.6));
        fig.mixer.update(dt);
      } else {
        fig.update(dt, speed, 0);
      }
    } else {
      figureState.has = false;
    }
  }

  if (false && figure) {
    const op = snap.opponent;
    if (op && snap.opponentVisible) {
      if (!figure.has) {
        figure.x = op.x;
        figure.z = op.y;
        figure.has = true;
      }
      const dx = op.x - figure.x;
      const dz = op.y - figure.z;
      figure.x += dx * 0.22;
      figure.z += dz * 0.22;
      const speed = Math.hypot(dx, dz) / Math.max(dt, 0.001);
      if (Math.hypot(dx, dz) > 0.015) figure.angle = Math.atan2(dx, dz);
      figure.group.visible = true;
      if (figureMats && snap.opponentCharacter) {
        const pal = paletteFor(snap.opponentCharacter);
        if (figureMats.coat.color.getHex() !== pal.coat) {
          figureMats.coat.color.setHex(pal.coat);
          figureMats.dark.color.setHex(pal.accent);
        }
      }
      figure.group.position.set(figure.x, 0, figure.z);
      figure.group.rotation.y = figure.angle;
      walkPhase += dt * (2 + speed * 5);
      const swing = Math.sin(walkPhase) * Math.min(0.55, 0.12 + speed * 0.14);
      figure.legL.rotation.x = swing;
      figure.legR.rotation.x = -swing;
      figure.armL.rotation.x = -swing * 0.7;
      figure.armR.rotation.x = swing * 0.7;
    } else {
      figure.group.visible = false;
      figure.has = false;
    }
  }

  if (dust) {
    dust.position.set(posX, 0, posZ);
    dust.rotation.y = yaw;
  }

  scene.fog.density = snap.hidden ? 0.2 : 0.062;
  renderer.render(scene, camera);
  cam.angle = yaw;
}

export function minimap(canvas, snap, map, role) {
  if (!canvas || !map) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cw = Math.floor((canvas.clientWidth || 128) * dpr);
  const ch = Math.floor((canvas.clientHeight || 88) * dpr);
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, cw, ch);
  const pad = 5 * dpr;
  const cell = Math.min((cw - pad * 2) / map.w, (ch - pad * 2) / map.h);
  const ox = pad + ((cw - pad * 2) - cell * map.w) / 2;
  const oy = pad + ((ch - pad * 2) - cell * map.h) / 2;

  g.fillStyle = 'rgba(4,4,7,0.6)';
  g.fillRect(0, 0, cw, ch);
  for (let y = 0; y < map.h; y += 1) {
    for (let x = 0; x < map.w; x += 1) {
      if (map.grid[y][x] !== 1) continue;
      g.fillStyle = 'rgba(122,126,140,0.45)';
      g.fillRect(ox + x * cell, oy + y * cell, Math.max(1, cell), Math.max(1, cell));
    }
  }
  (map.spots || []).forEach((sp) => {
    g.fillStyle = 'rgba(198,158,96,0.8)';
    g.fillRect(ox + sp.x * cell, oy + sp.y * cell, Math.max(1.5, cell), Math.max(1.5, cell));
  });
  const px = ox + snap.self.x * cell;
  const py = oy + snap.self.y * cell;
  g.beginPath();
  g.moveTo(px + Math.cos(yaw) * cell * 1.6, py + Math.sin(yaw) * cell * 1.6);
  g.lineTo(px + Math.cos(yaw + 2.5) * cell * 1.1, py + Math.sin(yaw + 2.5) * cell * 1.1);
  g.lineTo(px + Math.cos(yaw - 2.5) * cell * 1.1, py + Math.sin(yaw - 2.5) * cell * 1.1);
  g.closePath();
  g.fillStyle = role === 'hunter' ? 'rgba(255,120,120,0.95)' : 'rgba(210,225,255,0.95)';
  g.fill();
}

export function reset() {
  lastNow = 0;
}

window.HushScene = { render, minimap, look, heading, setYaw, reset, lookState: () => ({ yaw, pitch }) };

window.__hush3d = () => ({
  ready,
  calls: renderer ? renderer.info.render.calls : -1,
  tris: renderer ? renderer.info.render.triangles : -1,
  pos: camera ? [camera.position.x, camera.position.y, camera.position.z] : null,
  yaw,
  children: scene ? scene.children.length : -1,
  torch: torch ? torch.intensity : -1,
  level: currentLevelId,
  shadows: renderer ? renderer.shadowMap.enabled : null
});

window.__scene = () => scene;
window.__torch = () => torch;
window.__arms = () => arms;
window.__doors = (list) => { if (house) house.setDoors(list); };
window.__house = () => house;
window.__level = () => levelRoot;
window.__cam = () => camera;

window.__three = THREE;
window.__vec3 = THREE.Vector3;
window.__mesh = THREE.Mesh;
window.__boxGeo = THREE.BoxGeometry;
window.__basicMat = THREE.MeshBasicMaterial;
