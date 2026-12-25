/* HUSH 3D - the people.
 * A low poly humanoid with real proportions: head with a face, hair, neck,
 * jacket, arms with hands, trousers, shoes. Two segment limbs so it walks
 * like a person instead of sliding.
 */
import * as THREE from '/vendor/three.module.js';

const SKIN = 0x9a6f57;

function faceTexture(skinHex) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  const skin = '#' + skinHex.toString(16).padStart(6, '0');
  g.fillStyle = skin;
  g.fillRect(0, 0, size, size);

  // soft shading down the sides and under the jaw
  const side = g.createLinearGradient(0, 0, size, 0);
  side.addColorStop(0, 'rgba(0,0,0,0.35)');
  side.addColorStop(0.5, 'rgba(0,0,0,0)');
  side.addColorStop(1, 'rgba(0,0,0,0.35)');
  g.fillStyle = side;
  g.fillRect(0, 0, size, size);
  const jaw = g.createLinearGradient(0, size * 0.6, 0, size);
  jaw.addColorStop(0, 'rgba(0,0,0,0)');
  jaw.addColorStop(1, 'rgba(0,0,0,0.28)');
  g.fillStyle = jaw;
  g.fillRect(0, 0, size, size);

  // brows
  g.fillStyle = 'rgba(40,26,20,0.85)';
  g.fillRect(size * 0.26, size * 0.34, size * 0.16, size * 0.022);
  g.fillRect(size * 0.58, size * 0.34, size * 0.16, size * 0.022);

  // eye sockets
  g.fillStyle = 'rgba(30,18,14,0.35)';
  g.beginPath();
  g.ellipse(size * 0.34, size * 0.42, size * 0.075, size * 0.045, 0, 0, 6.283);
  g.fill();
  g.beginPath();
  g.ellipse(size * 0.66, size * 0.42, size * 0.075, size * 0.045, 0, 0, 6.283);
  g.fill();

  // eyes
  g.fillStyle = '#f2ece4';
  g.beginPath();
  g.ellipse(size * 0.34, size * 0.42, size * 0.05, size * 0.028, 0, 0, 6.283);
  g.fill();
  g.beginPath();
  g.ellipse(size * 0.66, size * 0.42, size * 0.05, size * 0.028, 0, 0, 6.283);
  g.fill();
  g.fillStyle = '#231a16';
  g.beginPath();
  g.arc(size * 0.34, size * 0.42, size * 0.021, 0, 6.283);
  g.fill();
  g.beginPath();
  g.arc(size * 0.66, size * 0.42, size * 0.021, 0, 6.283);
  g.fill();

  // nose
  g.strokeStyle = 'rgba(60,36,28,0.5)';
  g.lineWidth = size * 0.012;
  g.beginPath();
  g.moveTo(size * 0.5, size * 0.44);
  g.lineTo(size * 0.5, size * 0.6);
  g.stroke();
  g.fillStyle = 'rgba(60,36,28,0.35)';
  g.beginPath();
  g.ellipse(size * 0.5, size * 0.63, size * 0.035, size * 0.02, 0, 0, 6.283);
  g.fill();

  // mouth
  g.strokeStyle = 'rgba(90,40,40,0.75)';
  g.lineWidth = size * 0.016;
  g.beginPath();
  g.moveTo(size * 0.41, size * 0.76);
  g.quadraticCurveTo(size * 0.5, size * 0.79, size * 0.59, size * 0.76);
  g.stroke();

  // stubble
  g.fillStyle = 'rgba(30,20,18,0.12)';
  g.beginPath();
  g.ellipse(size * 0.5, size * 0.78, size * 0.2, size * 0.12, 0, 0, 6.283);
  g.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

function hairTexture(colour) {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = colour;
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i += 1) {
    g.strokeStyle = Math.random() > 0.5 ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.06)';
    g.beginPath();
    const x = Math.random() * size;
    const y = Math.random() * size;
    g.moveTo(x, y);
    g.lineTo(x + (Math.random() - 0.5) * 6, y + 6 + Math.random() * 10);
    g.stroke();
  }
  return new THREE.CanvasTexture(c);
}

function jacketTexture(base, dark) {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < size; i += 4) {
    g.fillStyle = 'rgba(0,0,0,0.06)';
    g.fillRect(0, i, size, 1);
  }
  for (let i = 0; i < 300; i += 1) {
    g.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.08)';
    g.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }
  g.fillStyle = dark;
  g.fillRect(size * 0.44, 0, size * 0.12, size);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function buildHumanoid(palette) {
  const p = palette || {};
  const skinColor = p.skin || SKIN;
  const coat = p.coat || 0x2a2d36;
  const coatDark = p.accent || 0x14151a;

  const mats = {
    skin: new THREE.MeshLambertMaterial({ color: skinColor }),
    face: new THREE.MeshLambertMaterial({ map: faceTexture(skinColor) }),
    hair: new THREE.MeshLambertMaterial({ map: hairTexture(p.hair || '#141010') }),
    coat: new THREE.MeshLambertMaterial({ map: jacketTexture('#' + coat.toString(16).padStart(6, '0'), '#' + coatDark.toString(16).padStart(6, '0')) }),
    coatPlain: new THREE.MeshLambertMaterial({ color: coat }),
    trouser: new THREE.MeshLambertMaterial({ color: p.trousers || 0x22242c }),
    shoe: new THREE.MeshLambertMaterial({ color: 0x0d0d10 })
  };

  const group = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 0.92;
  group.add(hips);

  // pelvis
  const pelvis = new THREE.Mesh(new THREE.CapsuleGeometry(0.135, 0.06, 4, 10), mats.trouser);
  pelvis.scale.set(1, 1, 0.78);
  pelvis.position.y = 0.01;
  hips.add(pelvis);

  // torso
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.155, 0.34, 6, 12), mats.coat);
  torso.position.y = 0.32;
  torso.scale.set(1.05, 1, 0.72);
  hips.add(torso);

  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.168, 0.18, 6, 12), mats.coat);
  chest.position.y = 0.42;
  chest.scale.set(1.02, 1, 0.7);
  hips.add(chest);

  // neck + head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.1, 10), mats.skin);
  neck.position.y = 0.62;
  hips.add(neck);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.1, 0.06, 12, 1, true), mats.coatPlain);
  collar.position.y = 0.585;
  hips.add(collar);

  const headGroup = new THREE.Group();
  headGroup.position.y = 0.73;
  hips.add(headGroup);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.108, 18, 16), mats.skin);
  skull.scale.set(0.92, 1.08, 0.98);
  headGroup.add(skull);

  const faceGeo = new THREE.SphereGeometry(0.1095, 26, 22, Math.PI / 2 - 0.60, 1.20, Math.PI / 2 - 0.62, 1.24);
  const face = new THREE.Mesh(faceGeo, mats.face);
  face.scale.set(0.92, 1.08, 0.98);
  headGroup.add(face);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.114, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.38), mats.hair);
  hair.position.set(0, 0.012, -0.012);
  hair.scale.set(0.97, 1.10, 1.04);
  headGroup.add(hair);

  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), mats.skin);
  jaw.position.set(0, -0.055, 0.018);
  jaw.scale.set(0.92, 0.7, 0.95);
  headGroup.add(jaw);

  function arm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.172, 0.485, 0);
    hips.add(shoulder);

    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.079, 14, 12), mats.coat);
    deltoid.scale.set(1, 0.95, 0.94);
    shoulder.add(deltoid);

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.21, 4, 10), mats.coat);
    upper.position.y = -0.125;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -0.255;
    shoulder.add(elbow);

    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.049, 0.19, 4, 10), mats.coat);
    fore.position.y = -0.105;
    elbow.add(fore);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), mats.skin);
    hand.scale.set(0.82, 1.05, 0.6);
    hand.position.y = -0.245;
    elbow.add(hand);

    const fingers = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.05, 4, 8), mats.skin);
    fingers.rotation.x = Math.PI / 2;
    fingers.scale.set(1, 1, 0.7);
    fingers.position.set(0, -0.285, 0.016);
    elbow.add(fingers);

    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.035, 4, 6), mats.skin);
    thumb.position.set(side * -0.035, -0.245, 0.022);
    thumb.rotation.z = side * 0.5;
    elbow.add(thumb);

    return { shoulder, elbow };
  }

  function leg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.085, -0.02, 0);
    hips.add(hip);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.24, 4, 10), mats.trouser);
    thigh.position.y = -0.17;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.36;
    hip.add(knee);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.24, 4, 10), mats.trouser);
    shin.position.y = -0.15;
    knee.add(shin);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.075, 0.24), mats.shoe);
    shoe.position.set(0, -0.32, 0.045);
    knee.add(shoe);

    return { hip, knee };
  }

  const leftArm = arm(-1);
  const rightArm = arm(1);
  const leftLeg = leg(-1);
  const rightLeg = leg(1);

  group.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });

  let phase = 0;

  return {
    group,
    update(dt, speed, turning) {
      const moving = speed > 0.15;
      phase += dt * (moving ? 3.4 + speed * 1.6 : 1.1);
      const amp = moving ? Math.min(0.75, 0.25 + speed * 0.22) : 0.04;
      const s = Math.sin(phase);
      const c = Math.cos(phase);

      leftLeg.hip.rotation.x = s * amp;
      rightLeg.hip.rotation.x = -s * amp;
      leftLeg.knee.rotation.x = Math.max(0, -s) * amp * 1.5;
      rightLeg.knee.rotation.x = Math.max(0, s) * amp * 1.5;

      leftArm.shoulder.rotation.x = -s * amp * 0.85;
      rightArm.shoulder.rotation.x = s * amp * 0.85;
      leftArm.elbow.rotation.x = -0.18 - Math.max(0, s) * 0.35;
      rightArm.elbow.rotation.x = -0.18 - Math.max(0, -s) * 0.35;

      hips.position.y = 0.92 + (moving ? Math.abs(c) * 0.02 : Math.sin(phase * 0.6) * 0.006);
      hips.rotation.y = turning || 0;
      headGroup.rotation.y = Math.sin(phase * 0.35) * 0.12;
      headGroup.rotation.x = Math.sin(phase * 0.5) * 0.04;
    }
  };
}
