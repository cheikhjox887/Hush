/* HUSH 3D - real furniture.
 * CC0 models from the Kenney furniture kit, normalised to metres so a bed is
 * bed sized and a fridge is fridge sized. Everything loads once at boot and is
 * then cloned per room, so a level rebuild never waits on the network.
 */
import * as THREE from '/vendor/three.module.js';
import { GLTFLoader } from '/vendor/loaders/GLTFLoader.js';

const DIR = '/models/furniture/';

// target footprint in metres: [width, depth]. Models keep their own height.
const SPEC = {
  bedDouble: [1.5, 2.0],
  bedSingle: [1.0, 2.0],
  cabinetBedDrawer: [0.55, 0.45],
  sideTableDrawers: [0.5, 0.45],
  bookcaseClosedDoors: [1.15, 0.6],
  bookcaseOpen: [0.85, 0.35],
  cabinetTelevision: [1.4, 0.45],
  televisionModern: [1.05, 0.12],
  loungeSofa: [0.95, 0.9],
  loungeSofaLong: [1.95, 0.9],
  tableCoffee: [1.1, 0.62],
  tableCoffeeSquare: [0.8, 0.8],
  rugRectangle: [2.4, 1.5],
  rugRound: [1.9, 1.9],
  plantSmall1: [0.4, 0.4],
  pottedPlant: [0.55, 0.55],
  chairRounded: [0.5, 0.5],
  chair: [0.45, 0.45],
  desk: [1.25, 0.62],
  kitchenCabinet: [0.6, 0.6],
  kitchenCabinetDrawer: [0.6, 0.6],
  kitchenCabinetUpper: [0.6, 0.36],
  kitchenFridge: [0.72, 0.72],
  kitchenStove: [0.6, 0.6],
  kitchenSink: [0.6, 0.6],
  kitchenBar: [0.6, 0.5],
  kitchenMicrowave: [0.5, 0.36],
  trashcan: [0.36, 0.36],
  bathroomSink: [0.62, 0.46],
  bathroomCabinet: [0.5, 0.36],
  bathtub: [1.7, 0.76],
  toilet: [0.42, 0.66],
  shower: [0.9, 0.9],
  bathroomMirror: [0.6, 0.1],
  doorway: [1.0, 0.2],
  wallDoorway: [1.0, 0.12],
  wallWindow: [1.0, 0.12],
  paneling: [1.0, 0.06],
  coatRackStanding: [0.45, 0.45],
  cardboardBoxClosed: [0.42, 0.42],
  ceilingFan: [1.2, 1.2],
  lampWall: [0.3, 0.2],
  lampRoundTable: [0.28, 0.28],
  pillow: [0.45, 0.3]
};

const NAMES = Object.keys(SPEC);

const protos = new Map();
let loading = null;
let done = false;

function loadOne(loader, name) {
  return new Promise((resolve) => {
    loader.load(
      DIR + name + '.glb',
      (gltf) => {
        const root = gltf.scene;
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        box.getSize(size);
        const spec = SPEC[name];
        const sx = spec[0] / Math.max(0.001, size.x);
        const sz = spec[1] / Math.max(0.001, size.z);
        const scale = (sx + sz) / 2;
        root.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = true;
          o.receiveShadow = true;
          if (o.material) {
            o.material = o.material.clone();
            o.material.side = THREE.FrontSide;
            // Kenney's palette is bright showroom colour; pull it down into a
            // dark house lit by one torch
            if (o.material.color) {
              o.material.color.multiplyScalar(0.5);
              const hsl = { h: 0, s: 0, l: 0 };
              o.material.color.getHSL(hsl);
              o.material.color.setHSL(hsl.h, hsl.s * 0.32, hsl.l * 0.9);
            }
            if (o.material.roughness !== undefined) o.material.roughness = Math.min(1, o.material.roughness + 0.25);
          }
        });
        protos.set(name, { root, scale, size, minY: box.min.y * scale, height: size.y * scale });
        resolve(true);
      },
      undefined,
      () => resolve(false)
    );
  });
}

export function preloadFurniture() {
  if (loading) return loading;
  const loader = new GLTFLoader();
  loading = Promise.all(NAMES.map((n) => loadOne(loader, n))).then(() => {
    done = true;
    return protos.size;
  });
  return loading;
}

export function furnitureReady() {
  return done;
}

// A piece ready to drop on the floor at x/z, facing +z rotated by ry.
export function piece(name, opts) {
  const proto = protos.get(name);
  if (!proto) return null;
  const o = opts || {};
  const holder = new THREE.Group();
  const inner = proto.root.clone(true);
  inner.scale.setScalar(proto.scale * (o.scale || 1));
  inner.position.y = -proto.minY * (o.scale || 1);
  if (o.y) inner.position.y += o.y;
  holder.add(inner);
  holder.position.set(o.x || 0, 0, o.z || 0);
  holder.rotation.y = o.ry || 0;
  if (o.tint) {
    inner.traverse((c) => {
      if (c.isMesh && c.material && c.material.color) {
        c.material = c.material.clone();
        c.material.color.offsetHSL(0, 0, o.tint);
      }
    });
  }
  return holder;
}

export function pieceHeight(name) {
  const proto = protos.get(name);
  return proto ? proto.height : 0;
}

export const FURNITURE_NAMES = NAMES;
