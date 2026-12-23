/**
 * models.js — every visible thing is built from Three.js primitives
 * (boxes, cylinders, spheres, cones, extrusions) right here in code.
 * No models, no textures, no downloads. Canvas textures are drawn
 * procedurally for signs / road surfaces.
 *
 * Conventions:
 *   - Tuk-tuk faces +Z (front at +Z). Cow faces +X. Houses face +Z.
 *   - Each factory returns a Group whose origin sits on the ground.
 */
import * as THREE from 'three';
import { STRINGS } from '../strings.js';

/* ---------------------------------------------------------------- helpers */

export function makeRng(seed = 1234567) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const std = (color, opts = {}) => new THREE.MeshStandardMaterial({
  color, roughness: opts.roughness ?? 0.85, metalness: opts.metalness ?? 0.0,
  flatShading: opts.flat ?? false,
  transparent: opts.transparent ?? false, opacity: opts.opacity ?? 1,
  emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.emissiveIntensity ?? 1,
  side: opts.side ?? THREE.FrontSide,
});

export const MAT = {
  black: std(0x1c1f26, { roughness: 0.6 }),
  tyre: std(0x14151a, { roughness: 0.95 }),
  chrome: std(0xd9e2ec, { roughness: 0.25, metalness: 0.85 }),
  darkMetal: std(0x333a45, { roughness: 0.45, metalness: 0.6 }),
  tukYellow: std(0xffb800, { roughness: 0.35, metalness: 0.15 }),
  tukYellowDark: std(0xf59b00, { roughness: 0.45, metalness: 0.1 }),
  canopy: std(0x20242e, { roughness: 0.7 }),
  seat: std(0x3a2c22, { roughness: 0.9 }),
  glass: std(0xbfe8ff, { roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.42 }),
  lensOn: std(0xfff2b0, { emissive: 0xffdf7e, emissiveIntensity: 1.6, roughness: 0.3 }),
  tailRed: std(0xd92323, { emissive: 0xa30d0d, emissiveIntensity: 0.9, roughness: 0.3 }),
  indicator: std(0xff8c1a, { emissive: 0xcc5e00, emissiveIntensity: 0.7, roughness: 0.4 }),
  wood: std(0x8a5a33, { roughness: 0.95 }),
  woodDark: std(0x65401f, { roughness: 0.95 }),
  leafDark: std(0x2e8b3a, { roughness: 0.95, flat: true }),
  leaf: std(0x3fae4a, { roughness: 0.95, flat: true }),
  leafLight: std(0x63c95e, { roughness: 0.95, flat: true }),
  trunk: std(0x7a4a28, { roughness: 1 }),
  white: std(0xffffff, { roughness: 0.8 }),
  cream: std(0xfff6e8, { roughness: 0.85 }),
  pink: std(0xff7eb0, { roughness: 0.6 }),
  pinkDeep: std(0xff4d94, { roughness: 0.55 }),
  gold: std(0xffc93e, { roughness: 0.3, metalness: 0.7 }),
  red: std(0xe01e37, { roughness: 0.35 }),
  cowWhite: std(0xffffff, { roughness: 0.95 }),
  cowBlack: std(0x23252c, { roughness: 0.95 }),
  cowPink: std(0xf7b8c8, { roughness: 0.85 }),
  skin: std(0xc68642, { roughness: 0.8 }),
};

// Shared geometry cache: hundreds of meshes reuse the same primitive
// geometry instead of allocating thousands of GPU buffers (phone memory!).
const geoCache = new Map();
function cachedGeo(key, make) {
  let g = geoCache.get(key);
  if (!g) { g = make(); geoCache.set(key, g); }
  return g;
}
const f3 = (n) => n.toFixed(3);
function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const geo = cachedGeo(`b:${f3(w)},${f3(h)},${f3(d)}`, () => new THREE.BoxGeometry(w, h, d));
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function cyl(rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 14) {
  const geo = cachedGeo(`c:${f3(rt)},${f3(rb)},${f3(h)},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function sph(r, mat, x = 0, y = 0, z = 0, wSeg = 14, hSeg = 10) {
  const geo = cachedGeo(`s:${f3(r)},${wSeg},${hSeg}`, () => new THREE.SphereGeometry(r, wSeg, hSeg));
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
/** Cylinder stretched between two points (limbs, arms, stalks). */
function limbBetween(a, b, radius, mat) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = cachedGeo(`l:${f3(radius)},${f3(len)}`, () => new THREE.CylinderGeometry(radius, radius, len, 8));
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  m.castShadow = true;
  return m;
}

/* ------------------------------------------------------ canvas textures */

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const texCache = {};
export function roadTexture() {
  if (texCache.road) return texCache.road;
  const rng = makeRng(42);
  texCache.road = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#565d66'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const v = 70 + Math.floor(rng() * 55);
      g.fillStyle = `rgb(${v},${v + 4},${v + 10})`;
      g.fillRect(rng() * w, rng() * h, 2, 2);
    }
    g.strokeStyle = 'rgba(30,32,38,.5)'; g.lineWidth = 1.5;
    for (let i = 0; i < 7; i++) {
      g.beginPath();
      let x = rng() * w, y = rng() * h;
      g.moveTo(x, y);
      for (let j = 0; j < 4; j++) { x += (rng() - 0.5) * 40; y += (rng() - 0.5) * 40; g.lineTo(x, y); }
      g.stroke();
    }
  });
  texCache.road.wrapS = texCache.road.wrapT = THREE.RepeatWrapping;
  return texCache.road;
}

export function grassTexture() {
  if (texCache.grass) return texCache.grass;
  const rng = makeRng(99);
  texCache.grass = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#5db84e'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 3200; i++) {
      g.fillStyle = rng() > 0.5 ? '#4da33f' : '#71cc60';
      g.fillRect(rng() * w, rng() * h, 2, 3 + rng() * 3);
    }
  });
  texCache.grass.wrapS = texCache.grass.wrapT = THREE.RepeatWrapping;
  return texCache.grass;
}

export function checkerTexture() {
  if (texCache.checker) return texCache.checker;
  texCache.checker = canvasTexture(256, 64, (g, w, h) => {
    const s = 32;
    for (let y = 0; y < h / s; y++) for (let x = 0; x < w / s; x++) {
      g.fillStyle = (x + y) % 2 ? '#1c1f26' : '#ffffff';
      g.fillRect(x * s, y * s, s, s);
    }
  });
  texCache.checker.wrapS = THREE.RepeatWrapping;
  texCache.checker.repeat.set(3, 1);
  return texCache.checker;
}

export function signTexture(text, { bg = '#ffcf3d', fg = '#22222a', border = '#22222a', font = 74 } = {}) {
  return canvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = border; g.lineWidth = 18; g.strokeRect(9, 9, w - 18, h - 18);
    g.fillStyle = fg;
    g.font = `900 ${font}px "Arial Black", Arial, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 4);
  });
}

export function weddingSignTexture() {
  if (texCache.wedding) return texCache.wedding;
  texCache.wedding = canvasTexture(1024, 256, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#ff8fb5'); grad.addColorStop(1, '#ff4d94');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ffffff'; g.lineWidth = 10; g.strokeRect(14, 14, w - 28, h - 28);
    const heart = (x, y, s, col) => {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(x, y + s * 0.9);
      g.bezierCurveTo(x - s * 1.4, y, x - s * 0.5, y - s * 1.1, x, y - s * 0.35);
      g.bezierCurveTo(x + s * 0.5, y - s * 1.1, x + s * 1.4, y, x, y + s * 0.9);
      g.fill();
    };
    heart(70, 130, 34, '#ffffff'); heart(w - 70, 130, 34, '#ffffff');
    heart(150, 128, 18, '#ffd7e6'); heart(w - 150, 128, 18, '#ffd7e6');
    g.font = '900 118px "Arial Black", Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 16; g.strokeStyle = '#8e1450';
    g.strokeText(STRINGS.signs.wedding, w / 2, h / 2 + 8);
    g.fillStyle = '#ffffff';
    g.fillText(STRINGS.signs.wedding, w / 2, h / 2 + 8);
  });
  return texCache.wedding;
}

export function plateTexture() {
  if (texCache.plate) return texCache.plate;
  texCache.plate = canvasTexture(256, 160, (g, w, h) => {
    g.fillStyle = '#15171d'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ffd23e'; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#ffd23e';
    g.font = '900 52px "Arial Black", Arial, sans-serif';
    g.textAlign = 'center';
    const words = STRINGS.signs.plate.split(' ');
    g.fillText(words[0] || '', w / 2, 62);
    g.fillText(words.slice(1).join(' '), w / 2, 122);
  });
  return texCache.plate;
}

export function bannerTexture() {
  if (texCache.banner) return texCache.banner;
  const rng = makeRng(7);
  texCache.banner = canvasTexture(128, 384, (g, w, h) => {
    g.fillStyle = '#ff5d8f'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e8437c';
    for (let i = 0; i < 26; i++) g.fillRect(rng() * w, rng() * h, 12, 12);
    const heart = (x, y, s) => {
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.moveTo(x, y + s * 0.85);
      g.bezierCurveTo(x - s * 1.3, y, x - s * 0.45, y - s, x, y - s * 0.3);
      g.bezierCurveTo(x + s * 0.45, y - s, x + s * 1.3, y, x, y + s * 0.85);
      g.fill();
    };
    heart(w / 2, 110, 30); heart(w / 2, 210, 22); heart(w / 2, 300, 28);
  });
  return texCache.banner;
}

export function heartMesh(size = 0.3, mat = MAT.pinkDeep) {
  const s = size;
  const shape = new THREE.Shape();
  shape.moveTo(0, -s * 0.9);
  shape.bezierCurveTo(-s * 1.5, s * 0.1, -s * 0.55, s * 1.15, 0, s * 0.45);
  shape.bezierCurveTo(s * 0.55, s * 1.15, s * 1.5, s * 0.1, 0, -s * 0.9);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: s * 0.55, bevelEnabled: true, bevelThickness: s * 0.12, bevelSize: s * 0.12, bevelSegments: 2 });
  geo.center();
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}

/* ------------------------------------------------------------------ cake */

const CAKE_TIERS = [
  { radius: 0.64, height: 0.52, sponge: 0xffd9e8, icing: 0xff5d8f },
  { radius: 0.51, height: 0.46, sponge: 0xffffff, icing: 0xff8fb5 },
  { radius: 0.39, height: 0.42, sponge: 0xffe3f0, icing: 0xff4d94 },
];

function createCakeTier(cfg, index, rng) {
  const g = new THREE.Group();
  const spongeMat = std(cfg.sponge, { roughness: 0.75 });
  const icingMat = std(cfg.icing, { roughness: 0.45 });

  // gold plate under the bottom tier only
  if (index === 0) {
    const plate = cyl(cfg.radius + 0.16, cfg.radius + 0.2, 0.07, MAT.gold, 0, 0.035, 0, 24);
    g.add(plate);
  }
  const bodyY = 0.06 + cfg.height / 2;
  g.add(cyl(cfg.radius, cfg.radius * 0.97, cfg.height, spongeMat, 0, bodyY, 0, 26));
  // icing cap + rim
  const topY = 0.06 + cfg.height;
  g.add(cyl(cfg.radius * 1.005, cfg.radius * 1.0, 0.1, icingMat, 0, topY - 0.03, 0, 26));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(cfg.radius * 0.99, 0.045, 8, 28), icingMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = topY - 0.06;
  rim.castShadow = true;
  g.add(rim);
  // icing drips running down the side
  const drips = 11;
  for (let i = 0; i < drips; i++) {
    const a = (i / drips) * Math.PI * 2 + rng() * 0.2;
    const len = 0.12 + rng() * 0.2;
    const drip = sph(0.05 + rng() * 0.02, icingMat, Math.cos(a) * cfg.radius * 0.99, topY - 0.1 - len / 2, Math.sin(a) * cfg.radius * 0.99, 8, 8);
    drip.scale.set(1, len / 0.09, 1);
    g.add(drip);
  }
  // piping balls around the top edge
  const balls = 12;
  for (let i = 0; i < balls; i++) {
    const a = (i / balls) * Math.PI * 2;
    g.add(sph(0.055, MAT.cream, Math.cos(a) * cfg.radius * 0.82, topY + 0.03, Math.sin(a) * cfg.radius * 0.82, 8, 8));
  }
  // strawberries around the top
  const strawMat = std(0xe8323f, { roughness: 0.35 });
  const leafMat = std(0x2f9e44, { roughness: 0.8 });
  const nStraw = index === 2 ? 5 : 6;
  for (let i = 0; i < nStraw; i++) {
    const a = (i / nStraw) * Math.PI * 2 + 0.3;
    const sx = Math.cos(a) * cfg.radius * 0.62;
    const sz = Math.sin(a) * cfg.radius * 0.62;
    const berry = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.17, 10), strawMat);
    berry.rotation.x = Math.PI; // point down into the icing
    berry.position.set(sx, topY + 0.1, sz);
    berry.castShadow = true;
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.07, 8), leafMat);
    leaf.position.set(sx, topY + 0.19, sz);
    leaf.castShadow = true;
    g.add(berry, leaf);
  }
  // little flowers sprinkled on the side facing the camera start
  for (let i = 0; i < 4; i++) {
    const a = -0.7 + i * 0.45 + rng() * 0.15;
    const fx = Math.sin(a) * cfg.radius * 1.0;
    const fz = -Math.cos(a) * cfg.radius * 1.0; // local -Z is the back of the tuk (camera side)
    const petal = std(i % 2 ? 0xffd23e : 0xffffff, { roughness: 0.6 });
    for (let p = 0; p < 5; p++) {
      const pa = (p / 5) * Math.PI * 2;
      g.add(sph(0.032, petal, fx + Math.cos(pa) * 0.045, bodyY + (rng() - 0.5) * 0.2, fz + Math.sin(pa) * 0.045, 6, 6));
    }
  }
  g.userData.height = cfg.height + 0.06;
  return g;
}

/**
 * The wedding cake. `userData.tiers` lists tier groups bottom->top; each
 * tier group's origin is at its base so CakeWobble can tilt/shear them.
 */
export function createCake() {
  const rng = makeRng(2024);
  const pivot = new THREE.Group(); // wobble pivot at the roof rack
  const tiers = [];
  let y = 0;
  CAKE_TIERS.forEach((cfg, i) => {
    const tier = createCakeTier(cfg, i, rng);
    tier.position.y = y;
    tier.userData.baseY = y;
    tier.userData.index = i;
    pivot.add(tier);
    tiers.push(tier);
    y += cfg.height + 0.06;
  });
  // topper: a big pink heart + cherries
  const heart = heartMesh(0.24, std(0xff2e7e, { roughness: 0.3 }));
  heart.position.set(0, y + 0.18, 0);
  pivot.add(heart);
  const cherryMat = std(0xd90429, { roughness: 0.2 });
  [-0.16, 0.16].forEach((x) => {
    pivot.add(sph(0.07, cherryMat, x, y + 0.02, 0.12, 10, 10));
    const stem = cyl(0.012, 0.012, 0.14, MAT.woodDark, x + 0.03, y + 0.11, 0.12, 6);
    stem.rotation.z = -0.4;
    pivot.add(stem);
  });
  pivot.userData.tiers = tiers;
  pivot.userData.topper = heart;
  pivot.userData.totalHeight = y + 0.35;
  return pivot;
}

/* --------------------------------------------------------------- tuk-tuk */

function createWheel(radius, width) {
  const spin = new THREE.Group(); // rotate .x to roll
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 18), MAT.tyre);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  spin.add(tire);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.55, radius * 0.55, width + 0.04, 12), MAT.tukYellowDark);
  hub.rotation.z = Math.PI / 2;
  hub.castShadow = true;
  spin.add(hub);
  const cap = sph(radius * 0.22, MAT.chrome, width / 2 + 0.03, 0, 0, 10, 8);
  spin.add(cap);
  // spokes so rolling is visible
  for (let i = 0; i < 3; i++) {
    const spoke = box(width + 0.05, radius * 1.5, 0.07, MAT.chrome, 0, 0, 0);
    spoke.rotation.x = (i / 3) * Math.PI;
    spin.add(spoke);
  }
  return spin;
}

/**
 * Tuk-tuk facing +Z.
 * userData: { bodyGroup (bounce/lean), frontFork (steer visual),
 *             wheels: {front, rearL, rearR} spin groups,
 *             exhaustTip, cakeMount, headlight }
 */
export function createTukTuk() {
  const group = new THREE.Group();
  const body = new THREE.Group(); // everything that bounces/leans
  group.add(body);

  /* ---- passenger tub (rear half) ---- */
  const tub = box(1.5, 0.8, 1.75, MAT.tukYellow, 0, 0.82, -0.42);
  body.add(tub);
  body.add(box(1.54, 0.14, 1.79, MAT.tukYellowDark, 0, 0.5, -0.42)); // lower skirt
  body.add(box(1.52, 0.1, 1.77, MAT.black, 0, 1.2, -0.42)); // top trim
  body.add(box(1.56, 0.12, 0.5, MAT.black, 0, 0.42, -1.28)); // rear bumper block
  // side trim stripes + door outlines
  [-1, 1].forEach((s) => {
    body.add(box(0.04, 0.12, 1.5, MAT.black, s * 0.76, 1.02, -0.42));
    body.add(box(0.03, 0.5, 0.06, MAT.black, s * 0.76, 0.85, -0.95));
    body.add(box(0.03, 0.5, 0.06, MAT.black, s * 0.76, 0.85, 0.08));
  });
  // bench seat inside
  body.add(box(1.3, 0.16, 0.5, MAT.seat, 0, 1.02, -0.95));
  body.add(box(1.3, 0.55, 0.14, MAT.seat, 0, 1.32, -1.18));

  /* ---- canopy ---- */
  [[-0.68, 0.28], [0.68, 0.28], [-0.68, -1.22], [0.68, -1.22]].forEach(([x, z]) => {
    body.add(box(0.09, 0.95, 0.09, MAT.black, x, 1.68, z));
  });
  const roof = box(1.62, 0.12, 1.78, MAT.canopy, 0, 2.18, -0.47);
  body.add(roof);
  [-0.72, 0.72].forEach((x) => { // rounded roof edge rails
    const rail = cyl(0.07, 0.07, 1.78, MAT.canopy, x, 2.22, -0.47, 8);
    rail.rotation.x = Math.PI / 2;
    body.add(rail);
  });
  // windshield
  const shield = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.72), MAT.glass);
  shield.position.set(0, 1.78, 0.33);
  shield.rotation.x = -0.28;
  body.add(shield);
  body.add(box(1.36, 0.07, 0.06, MAT.black, 0, 2.1, 0.24));
  // rear window
  const rearWin = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.55), MAT.glass);
  rearWin.position.set(0, 1.8, -1.24);
  rearWin.rotation.y = Math.PI;
  body.add(rearWin);

  /* ---- roof rack (cake sits here) ---- */
  const rackY = 2.3;
  [[-0.62, 0.3], [0.62, 0.3], [-0.62, -1.24], [0.62, -1.24]].forEach(([x, z]) => {
    body.add(box(0.06, 0.14, 0.06, MAT.darkMetal, x, rackY - 0.05, z));
  });
  const rackBarLong = (x) => { const b = cyl(0.03, 0.03, 1.6, MAT.chrome, x, rackY, -0.47, 8); b.rotation.x = Math.PI / 2; return b; };
  const rackBarCross = (z) => { const b = cyl(0.03, 0.03, 1.3, MAT.chrome, 0, rackY, z, 8); b.rotation.z = Math.PI / 2; return b; };
  body.add(rackBarLong(-0.62), rackBarLong(0.62), rackBarCross(0.3), rackBarCross(-0.47), rackBarCross(-1.24));

  /* ---- front cowl + dashboard ---- */
  const cowl = box(1.08, 1.05, 0.42, MAT.tukYellow, 0, 1.05, 0.88);
  cowl.rotation.x = 0.22;
  body.add(cowl);
  const cowlTop = sph(0.55, MAT.tukYellow, 0, 1.45, 0.8, 14, 10);
  cowlTop.scale.set(1, 0.55, 0.7);
  body.add(cowlTop);
  body.add(box(0.9, 0.3, 0.25, MAT.black, 0, 1.42, 0.55)); // dash
  // headlight
  const bucket = cyl(0.16, 0.18, 0.16, MAT.chrome, 0, 1.28, 1.1, 14);
  bucket.rotation.x = Math.PI / 2 - 0.22;
  body.add(bucket);
  const lens = sph(0.13, MAT.lensOn, 0, 1.3, 1.18, 12, 10);
  lens.scale.set(1, 1, 0.55);
  body.add(lens);
  [-0.42, 0.42].forEach((x) => body.add(sph(0.07, MAT.indicator, x, 1.28, 1.08, 8, 8)));
  // little horn under the dash (the round disc drivers tap)
  const hornDisc = cyl(0.11, 0.11, 0.05, MAT.black, 0, 1.32, 0.72, 12);
  hornDisc.rotation.x = Math.PI / 2.4;
  body.add(hornDisc);

  /* ---- handlebar + mirrors ---- */
  const bar = cyl(0.03, 0.03, 1.0, MAT.chrome, 0, 1.62, 0.52, 8);
  bar.rotation.z = Math.PI / 2;
  body.add(bar);
  [-0.48, 0.48].forEach((x) => {
    const grip = cyl(0.045, 0.045, 0.16, MAT.black, x, 1.62, 0.52, 8);
    grip.rotation.z = Math.PI / 2;
    body.add(grip);
    const stalk = limbBetween(new THREE.Vector3(x * 0.8, 1.62, 0.52), new THREE.Vector3(x * 0.95, 1.98, 0.45), 0.02, MAT.darkMetal);
    body.add(stalk);
    const mirror = sph(0.11, MAT.chrome, x * 0.98, 2.0, 0.44, 10, 8);
    mirror.scale.set(1.15, 0.85, 0.4);
    body.add(mirror);
  });

  /* ---- driver ---- */
  const driver = new THREE.Group();
  driver.position.set(0, 1.12, 0.28);
  const torso = cyl(0.2, 0.26, 0.62, std(0x2a9d8f, { roughness: 0.9 }), 0, 0.32, 0, 12);
  driver.add(torso);
  driver.add(box(0.44, 0.18, 0.3, std(0x264653, { roughness: 0.9 }), 0, 0.02, -0.02)); // hips
  const head = sph(0.19, MAT.skin, 0, 0.82, 0.02, 16, 12);
  driver.add(head);
  const helmet = sph(0.21, MAT.tukYellow, 0, 0.9, -0.01, 16, 10);
  helmet.scale.set(1, 0.72, 1);
  driver.add(helmet);
  driver.add(box(0.3, 0.05, 0.05, MAT.black, 0, 0.86, 0.17)); // sunglasses band
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.018, 6, 12, Math.PI), MAT.black);
  smile.position.set(0, 0.76, 0.19);
  smile.rotation.z = Math.PI;
  driver.add(smile);
  [-1, 1].forEach((s) => {
    // arms reaching forward-down to the grips (local: grips are at z +0.24, y +0.5 rel driver origin)
    driver.add(limbBetween(new THREE.Vector3(s * 0.22, 0.5, 0.05), new THREE.Vector3(s * 0.34, 0.38, 0.2), 0.065, std(0x2a9d8f, { roughness: 0.9 })));
    driver.add(sph(0.07, MAT.skin, s * 0.36, 0.37, 0.22, 8, 8));
    // legs bent, feet on floorboards
    driver.add(limbBetween(new THREE.Vector3(s * 0.13, 0.0, 0.08), new THREE.Vector3(s * 0.2, -0.22, 0.3), 0.08, std(0x264653, { roughness: 0.9 })));
    driver.add(box(0.11, 0.07, 0.24, MAT.black, s * 0.2, -0.3, 0.36));
  });
  body.add(driver);
  body.add(box(0.62, 0.14, 0.5, MAT.seat, 0, 1.08, 0.22)); // driver saddle

  /* ---- rear details: plate, lights, garland ---- */
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.39),
    new THREE.MeshStandardMaterial({ map: plateTexture(), roughness: 0.6 })
  );
  plate.position.set(0, 0.85, -1.31);
  plate.rotation.y = Math.PI;
  body.add(plate);
  [-0.52, 0.52].forEach((x) => {
    body.add(box(0.18, 0.24, 0.08, MAT.tailRed, x, 0.95, -1.3));
  });
  const garlandMatA = std(0xff8c1a, { roughness: 0.8 });
  const garlandMatB = std(0xffd23e, { roughness: 0.8 });
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const x = -0.6 + t * 1.2;
    const y = 2.05 - Math.sin(t * Math.PI) * 0.22;
    body.add(sph(0.045, i % 2 ? garlandMatA : garlandMatB, x, y, -1.26, 6, 6));
  }

  /* ---- wheels & front fork ---- */
  const frontFork = new THREE.Group();
  frontFork.position.set(0, 0.4, 1.08);
  const frontWheel = createWheel(0.4, 0.16);
  frontFork.add(frontWheel);
  [-0.13, 0.13].forEach((x) => {
    frontFork.add(limbBetween(new THREE.Vector3(x, 0, 0), new THREE.Vector3(x, 0.95, -0.42), 0.035, MAT.chrome));
  });
  const fender = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.09, 8, 14, Math.PI * 0.95), MAT.tukYellow);
  fender.rotation.y = Math.PI / 2;
  fender.rotation.z = 0; // torus arc in YZ plane after Y-rotation below
  fender.rotation.x = 0;
  fender.rotation.order = 'YXZ';
  fender.rotation.y = Math.PI / 2;
  fender.rotation.z = Math.PI * 0.03;
  fender.castShadow = true;
  frontFork.add(fender);
  group.add(frontFork);

  const rearL = createWheel(0.4, 0.2);
  rearL.position.set(-0.78, 0.4, -0.72);
  group.add(rearL);
  const rearR = createWheel(0.4, 0.2);
  rearR.position.set(0.78, 0.4, -0.72);
  group.add(rearR);
  [-1, 1].forEach((s) => {
    const mud = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.1, 8, 14, Math.PI * 0.8), MAT.tukYellowDark);
    mud.rotation.order = 'YXZ';
    mud.rotation.y = Math.PI / 2;
    mud.rotation.z = Math.PI * 0.1;
    mud.position.set(s * 0.78, 0.42, -0.72);
    mud.castShadow = true;
    body.add(mud);
    body.add(box(0.3, 0.34, 0.05, MAT.black, s * 0.78, 0.22, -1.22)); // mudflap
  });

  /* ---- exhaust ---- */
  const exhaust = cyl(0.055, 0.07, 0.55, MAT.darkMetal, 0.62, 0.38, -1.25, 10);
  exhaust.rotation.x = Math.PI / 2 - 0.25;
  body.add(exhaust);
  const exhaustTip = new THREE.Object3D();
  exhaustTip.position.set(0.62, 0.3, -1.52);
  body.add(exhaustTip);

  /* ---- cake mount ---- */
  const cakeMount = new THREE.Object3D();
  cakeMount.position.set(0, rackY + 0.04, -0.47);
  body.add(cakeMount);

  group.userData = {
    bodyGroup: body,
    frontFork,
    frontWheel,
    rearL,
    rearR,
    exhaustTip,
    cakeMount,
    driverHead: head,
  };
  return group;
}

/* ------------------------------------------------------------------- cow */

export function createCow() {
  const g = new THREE.Group(); // faces +X
  const bodyG = new THREE.Group();
  g.add(bodyG);

  const torso = sph(0.85, MAT.cowWhite, 0, 1.28, 0, 18, 14);
  torso.scale.set(1.35, 0.92, 0.85);
  bodyG.add(torso);
  const belly = sph(0.62, MAT.cowPink, 0.25, 0.95, 0, 14, 10);
  belly.scale.set(1.25, 0.75, 0.8);
  bodyG.add(belly);
  // black patches (flattened spheres hugging the body)
  const patches = [
    [0.45, 1.62, 0.55, 0.3], [-0.35, 1.7, -0.5, 0.36], [-0.7, 1.35, 0.62, 0.26],
    [0.75, 1.3, -0.6, 0.24], [-0.15, 1.15, 0.7, 0.28], [0.15, 1.45, -0.68, 0.22],
  ];
  patches.forEach(([x, y, z, r]) => {
    const p = sph(r, MAT.cowBlack, x, y, z, 10, 8);
    p.scale.set(1.15, 0.8, 0.35);
    p.lookAt(new THREE.Vector3(x * 2, y + 1, z * 2).add(new THREE.Vector3(0, 0, 0)));
    bodyG.add(p);
  });
  // udder
  bodyG.add(sph(0.26, MAT.cowPink, -0.62, 0.82, 0, 12, 10));
  [-0.1, 0.1].forEach((z) => bodyG.add(cyl(0.035, 0.045, 0.16, MAT.cowPink, -0.62 + z * 0.4, 0.62, z, 6)));

  /* head */
  const headG = new THREE.Group();
  headG.position.set(1.15, 1.5, 0);
  const skull = sph(0.42, MAT.cowWhite, 0.15, 0, 0, 14, 12);
  skull.scale.set(1.15, 1, 0.85);
  headG.add(skull);
  const muzzle = sph(0.3, MAT.cowPink, 0.55, -0.16, 0, 12, 10);
  muzzle.scale.set(1, 0.8, 0.95);
  headG.add(muzzle);
  [-0.12, 0.12].forEach((z) => headG.add(sph(0.045, MAT.cowBlack, 0.8, -0.14, z, 6, 6)));
  [-1, 1].forEach((s) => {
    headG.add(sph(0.075, MAT.black, 0.38, 0.12, s * 0.3, 8, 8)); // eyes
    const ear = sph(0.16, MAT.cowWhite, -0.1, 0.12, s * 0.42, 10, 8);
    ear.scale.set(0.8, 0.5, 1.25);
    headG.add(ear);
    const innerEar = sph(0.1, MAT.cowPink, -0.08, 0.1, s * 0.5, 8, 6);
    innerEar.scale.set(0.7, 0.4, 1.1);
    headG.add(innerEar);
    // horns: cream cones curving up/out
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.42, 8), std(0xf3e5c3, { roughness: 0.7 }));
    horn.position.set(-0.05, 0.42, s * 0.24);
    horn.rotation.x = s * -0.5;
    horn.rotation.z = -0.25;
    horn.castShadow = true;
    headG.add(horn);
  });
  // forelock tuft
  headG.add(sph(0.16, std(0x8a5a33, { roughness: 1 }), 0.12, 0.36, 0, 10, 8));
  // bell collar
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.055, 8, 18), std(0xe8323f, { roughness: 0.6 }));
  collar.position.set(-0.25, -0.18, 0);
  collar.rotation.y = Math.PI / 2;
  collar.castShadow = true;
  headG.add(collar);
  const bell = sph(0.1, MAT.gold, -0.1, -0.58, 0, 10, 8);
  bell.scale.set(1, 1.15, 1);
  headG.add(bell);
  bodyG.add(headG);

  /* legs (pivot at shoulder/hip so they can swing) */
  const legs = [];
  [[0.72, 0.34], [0.72, -0.34], [-0.72, 0.34], [-0.72, -0.34]].forEach(([x, z], i) => {
    const leg = new THREE.Group();
    leg.position.set(x, 1.02, z);
    leg.add(cyl(0.11, 0.07, 0.72, MAT.cowWhite, 0, -0.36, 0, 8));
    leg.add(cyl(0.075, 0.085, 0.3, MAT.cowWhite, 0, -0.82, 0, 8));
    leg.add(box(0.2, 0.1, 0.16, MAT.cowBlack, 0.03, -0.97, 0));
    leg.userData.phase = (i === 0 || i === 3) ? 0 : Math.PI;
    bodyG.add(leg);
    legs.push(leg);
  });

  /* tail */
  const tail = new THREE.Group();
  tail.position.set(-1.12, 1.55, 0);
  tail.add(cyl(0.035, 0.025, 0.85, MAT.cowWhite, -0.08, -0.42, 0, 6));
  const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.25, 8), MAT.cowBlack);
  tuft.position.set(-0.1, -0.92, 0);
  tuft.rotation.x = Math.PI;
  tuft.castShadow = true;
  tail.add(tuft);
  bodyG.add(tail);

  g.userData = { legs, head: headG, tail, bodyGroup: bodyG };
  return g;
}

/* ------------------------------------------------------- scenery pieces */

export function createTree(rng, big = false) {
  const g = new THREE.Group();
  const h = big ? 3.4 : 2.4;
  const trunk = cyl(0.16, 0.26, h, MAT.trunk, 0, h / 2, 0, 8);
  trunk.rotation.z = (rng() - 0.5) * 0.12;
  g.add(trunk);
  const greens = [MAT.leafDark, MAT.leaf, MAT.leafLight];
  const blobs = 3 + Math.floor(rng() * 2);
  for (let i = 0; i < blobs; i++) {
    const r = (big ? 1.5 : 1.1) * (0.7 + rng() * 0.5);
    const b = sph(r, greens[i % 3], (rng() - 0.5) * 1.6, h + 0.7 + rng() * 1.3, (rng() - 0.5) * 1.6, 10, 8);
    b.scale.y = 0.85;
    g.add(b);
  }
  if (rng() > 0.6) { // oranges!
    for (let i = 0; i < 5; i++) {
      g.add(sph(0.09, std(0xff8c1a, { roughness: 0.6 }), (rng() - 0.5) * 2.4, h + 0.5 + rng() * 1.6, (rng() - 0.5) * 2.4, 8, 8));
    }
  }
  return g;
}

export function createFlowerBush(rng) {
  const g = new THREE.Group();
  const cols = [0xff5d8f, 0xffd23e, 0xffffff, 0xff8c1a, 0xc77dff];
  for (let i = 0; i < 3; i++) {
    const b = sph(0.45 + rng() * 0.25, MAT.leaf, (rng() - 0.5) * 0.9, 0.35 + rng() * 0.2, (rng() - 0.5) * 0.9, 10, 8);
    b.scale.y = 0.7;
    g.add(b);
  }
  for (let i = 0; i < 6; i++) {
    g.add(sph(0.07, std(cols[i % cols.length], { roughness: 0.6 }), (rng() - 0.5) * 1.3, 0.6 + rng() * 0.3, (rng() - 0.5) * 1.3, 6, 6));
  }
  return g;
}

export function createHouse(rng) {
  const g = new THREE.Group(); // faces +Z
  const wallCols = [0xffe8c9, 0xffd7ba, 0xd8f3dc, 0xcaf0f8, 0xffe5ec, 0xfdfcdc];
  const roofCols = [0xd95d39, 0xb23a48, 0x774936, 0x9b2226];
  const wallMat = std(wallCols[Math.floor(rng() * wallCols.length)], { roughness: 0.95 });
  const roofMat = std(roofCols[Math.floor(rng() * roofCols.length)], { roughness: 0.9, flat: true });
  const W = 4 + rng() * 1.6, H = 2.5 + rng() * 0.8, D = 3.4 + rng();
  g.add(box(W + 0.3, 0.35, D + 0.3, std(0xb08968, { roughness: 1 }), 0, 0.17, 0));
  g.add(box(W, H, D, wallMat, 0, 0.35 + H / 2, 0));
  // prism roof via extruded triangle
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-W / 2 - 0.45, 0); roofShape.lineTo(W / 2 + 0.45, 0); roofShape.lineTo(0, 1.5); roofShape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: D + 0.7, bevelEnabled: false });
  roofGeo.translate(0, 0, -(D + 0.7) / 2);
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.position.y = 0.35 + H;
  roof.castShadow = true; roof.receiveShadow = true;
  g.add(roof);
  g.add(box(0.45, 0.9, 0.45, std(0x9c6644, { roughness: 1 }), W * 0.28, 0.35 + H + 0.9, 0));
  // door + front windows (+Z face)
  const doorMat = std(0x6f4e37, { roughness: 0.9 });
  g.add(box(0.95, 1.9, 0.1, doorMat, -W * 0.22, 1.3, D / 2 + 0.03));
  g.add(sph(0.06, MAT.gold, -W * 0.22 + 0.32, 1.3, D / 2 + 0.12, 8, 8));
  const winGlass = std(0x2b3a55, { roughness: 0.25, metalness: 0.3, emissive: 0xffe9a8, emissiveIntensity: 0.35 });
  const addWindow = (x, y, z, rotY) => {
    const wg = new THREE.Group();
    wg.position.set(x, y, z); wg.rotation.y = rotY;
    wg.add(box(0.95, 1.05, 0.06, MAT.white, 0, 0, 0));
    wg.add(box(0.78, 0.88, 0.09, winGlass, 0, 0, 0.01));
    wg.add(box(0.07, 0.88, 0.1, MAT.white, 0, 0, 0.02));
    wg.add(box(0.4, 1.05, 0.04, std(0x2a9d8f, { roughness: 0.9 }), -0.68, 0, 0));
    wg.add(box(0.4, 1.05, 0.04, std(0x2a9d8f, { roughness: 0.9 }), 0.68, 0, 0));
    g.add(wg);
  };
  addWindow(W * 0.24, 1.55, D / 2 + 0.04, 0);
  addWindow(W / 2 + 0.04, 1.5, 0.3, Math.PI / 2);
  // awning over the door
  const awn = box(1.5, 0.07, 0.9, std(0xff5d8f, { roughness: 0.9 }), -W * 0.22, 2.45, D / 2 + 0.4);
  awn.rotation.x = 0.45;
  g.add(awn);
  return g;
}

export function createLampPost() {
  const g = new THREE.Group();
  const iron = std(0x2d4a3e, { roughness: 0.6, metalness: 0.4 });
  g.add(cyl(0.22, 0.34, 0.5, iron, 0, 0.25, 0, 10));
  g.add(cyl(0.06, 0.09, 3.6, iron, 0, 2.1, 0, 8));
  g.add(cyl(0.13, 0.05, 0.25, iron, 0, 3.95, 0, 8));
  const bulb = sph(0.17, std(0xffe9a8, { emissive: 0xffc94d, emissiveIntensity: 1.1, roughness: 0.4 }), 0, 4.15, 0, 10, 8);
  bulb.castShadow = false;
  g.add(bulb);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.3, 8), iron);
  cap.position.y = 4.42; cap.castShadow = true;
  g.add(cap);
  g.add(sph(0.06, MAT.gold, 0, 4.62, 0, 8, 8));
  return g;
}

export function createCloud(rng) {
  const g = new THREE.Group();
  const mat = std(0xffffff, { roughness: 1, transparent: true, opacity: 0.92 });
  const n = 4 + Math.floor(rng() * 3);
  for (let i = 0; i < n; i++) {
    const b = sph(1.6 + rng() * 2.2, mat, (i - n / 2) * 2.2 + (rng() - 0.5), (rng() - 0.5) * 0.8, (rng() - 0.5) * 2, 10, 8);
    b.scale.y = 0.45;
    b.castShadow = false;
    g.add(b);
  }
  return g;
}

export function createWarningSign(text) {
  const g = new THREE.Group();
  g.add(cyl(0.05, 0.06, 1.7, MAT.darkMetal, 0, 0.85, 0, 8));
  g.add(box(0.3, 0.12, 0.3, MAT.darkMetal, 0, 0.06, 0));
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.78, 0.06),
    [MAT.darkMetal, MAT.darkMetal, MAT.darkMetal, MAT.darkMetal,
     new THREE.MeshStandardMaterial({ map: signTexture(text, { font: 88 }), roughness: 0.7 }), MAT.darkMetal]
  );
  board.position.y = 1.85;
  board.castShadow = true;
  g.add(board);
  return g;
}

export function createTrafficCone() {
  const g = new THREE.Group();
  g.add(box(0.55, 0.08, 0.55, std(0xe85d04, { roughness: 0.8 }), 0, 0.04, 0));
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.75, 12), std(0xf48c06, { roughness: 0.7 }));
  cone.position.y = 0.45; cone.castShadow = true;
  g.add(cone);
  g.add(cyl(0.17, 0.21, 0.16, MAT.white, 0, 0.42, 0, 12));
  return g;
}

/* ------------------------------------------------------------- obstacles */

export function createSpeedBump(width = 13) {
  const g = new THREE.Group();
  const yellow = std(0xffcf3d, { roughness: 0.7 });
  const blackM = std(0x23252c, { roughness: 0.8 });
  g.add(box(width, 0.14, 1.9, blackM, 0, 0.07, 0));
  const segs = 13;
  for (let i = 0; i < segs; i++) {
    const x = -width / 2 + (i + 0.5) * (width / segs);
    const h = 0.22;
    const seg = box(width / segs - 0.03, h, 1.5, i % 2 ? blackM : yellow, x, 0.08 + h / 2, 0);
    g.add(seg);
    // rounded crown: a flattened cylinder along the road width.
    // After rotation.z = π/2 the cylinder's local X points up in the world,
    // so scale.x flattens the height (top ≈ y 0.45, matching the physics).
    const capTop = cyl(0.8, 0.8, width / segs - 0.03, i % 2 ? blackM : yellow, x, 0.14, 0, 12);
    capTop.rotation.z = Math.PI / 2;
    capTop.scale.set(0.42, 1, 1);
    g.add(capTop);
  }
  return g;
}

export function createPothole(radius = 2.1) {
  const g = new THREE.Group();
  const rng = makeRng(555);
  // dusty cracked patch around the hole
  const patch = new THREE.Mesh(new THREE.CircleGeometry(radius * 1.7, 24), std(0x8a7a5f, { roughness: 1, transparent: true, opacity: 0.55 }));
  patch.rotation.x = -Math.PI / 2;
  patch.position.y = 0.032;
  patch.receiveShadow = true;
  g.add(patch);
  // the hole itself: dark disc + inverted cone crater (rim at road level)
  const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 24), std(0x14100c, { roughness: 1 }));
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.04;
  g.add(disc);
  const crater = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.88, 0.55, 20, 1, true), std(0x241a12, { roughness: 1, side: THREE.DoubleSide }));
  crater.rotation.x = Math.PI;
  crater.position.y = -0.22;
  g.add(crater);
  // crunchy rim rocks
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + rng() * 0.3;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14 + rng() * 0.16), std(rng() > 0.5 ? 0x9c8a70 : 0x6e6252, { roughness: 1, flat: true }));
    rock.position.set(Math.cos(a) * radius * (1.02 + rng() * 0.12), 0.08, Math.sin(a) * radius * (1.02 + rng() * 0.12));
    rock.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    rock.castShadow = true;
    g.add(rock);
  }
  // cracks radiating out
  for (let i = 0; i < 6; i++) {
    const a = rng() * Math.PI * 2;
    const len = 0.9 + rng() * 1.1;
    const crack = box(len, 0.015, 0.09, std(0x3a332a, { roughness: 1 }), Math.cos(a) * (radius + len / 2), 0.02, Math.sin(a) * (radius + len / 2));
    crack.rotation.y = -a;
    crack.castShadow = false;
    g.add(crack);
  }
  return g;
}

/* ------------------------------------------------------------ the venue */

export function createVenue() {
  const g = new THREE.Group(); // origin at the gate line, road centre
  const wallMat = std(0xfff1f2, { roughness: 0.9 });
  const trimMat = std(0xff8fb5, { roughness: 0.8 });
  const roofMat = std(0xff6fa5, { roughness: 0.85, flat: true });

  // gate pillars (on the verges, clear of the drivable road)
  [-7.3, 7.3].forEach((x) => {
    g.add(box(1.3, 6.2, 1.3, wallMat, x, 3.1, 0));
    g.add(box(1.6, 0.5, 1.6, trimMat, x, 5.9, 0));
    g.add(box(1.6, 0.45, 1.6, trimMat, x, 0.22, 0));
    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.1, 8), roofMat);
    finial.position.set(x, 6.7, 0); finial.castShadow = true;
    g.add(finial);
    g.add(sph(0.16, MAT.gold, x, 7.35, 0, 10, 8));
    // hanging hearts on the pillar faces
    [-1, 1].forEach((s) => {
      const h = heartMesh(0.22, MAT.pinkDeep);
      h.position.set(x + s * 0.35, 4.4, 0.72);
      g.add(h);
      const h2 = heartMesh(0.16, MAT.pink);
      h2.position.set(x + s * 0.35, 3.7, 0.72);
      g.add(h2);
    });
  });
  // banner across the top
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(15.6, 1.8, 0.5),
    [trimMat, trimMat, trimMat, trimMat,
     new THREE.MeshStandardMaterial({ map: weddingSignTexture(), roughness: 0.7 }),
     new THREE.MeshStandardMaterial({ map: weddingSignTexture(), roughness: 0.7 })]
  );
  banner.position.y = 5.4;
  banner.castShadow = true;
  g.add(banner);
  // scalloped bunting under the banner
  for (let i = 0; i <= 16; i++) {
    const x = -7 + i * (14 / 16);
    g.add(sph(0.17, i % 2 ? MAT.pink : MAT.cream, x, 4.42, 0.1, 8, 8));
  }
  // side towers
  [-11, 11].forEach((x) => {
    g.add(cyl(1.7, 2.0, 9, wallMat, x, 4.5, -6, 14));
    const cone = new THREE.Mesh(new THREE.ConeGeometry(2.3, 2.6, 10), roofMat);
    cone.position.set(x, 10.2, -6); cone.castShadow = true;
    g.add(cone);
    g.add(sph(0.22, MAT.gold, x, 11.7, -6, 10, 8));
    g.add(box(0.7, 1.3, 0.15, std(0x2b3a55, { roughness: 0.3 }), x, 6.4, -4.15));
    const h = heartMesh(0.25, MAT.pinkDeep);
    h.position.set(x, 3.4, -3.95);
    g.add(h);
  });
  // main hall behind the gate
  const hall = new THREE.Group();
  hall.position.set(0, 0, -16);
  hall.add(box(17, 6.5, 5, wallMat, 0, 3.25, 0));
  hall.add(box(17.6, 0.6, 5.6, trimMat, 0, 6.6, 0));
  const hallRoof = new THREE.Mesh(new THREE.ConeGeometry(9.5, 3.4, 4), roofMat);
  hallRoof.rotation.y = Math.PI / 4;
  hallRoof.scale.set(1.35, 1, 0.5);
  hallRoof.position.y = 8.5;
  hallRoof.castShadow = true;
  hall.add(hallRoof);
  // centre tower with a cross/heart finial
  hall.add(box(3.4, 5, 3.4, wallMat, 0, 8.6, 0));
  const towerRoof = new THREE.Mesh(new THREE.ConeGeometry(2.9, 2.6, 8), roofMat);
  towerRoof.position.y = 12.3; towerRoof.castShadow = true;
  hall.add(towerRoof);
  const topHeart = heartMesh(0.4, MAT.gold);
  topHeart.position.y = 14;
  hall.add(topHeart);
  // entrance + windows
  hall.add(box(3.2, 4.2, 0.2, std(0x6f4e37, { roughness: 0.9 }), 0, 2.1, 2.55));
  const winMat = std(0x2b3a55, { roughness: 0.25, emissive: 0xffe9a8, emissiveIntensity: 0.4 });
  [-6, -3.4, 3.4, 6].forEach((x) => hall.add(box(1.1, 1.8, 0.15, winMat, x, 3.6, 2.55)));
  [-6, -3.4, 3.4, 6].forEach((x) => hall.add(box(1.1, 1.4, 0.15, winMat, x, 5.4, 2.55)));
  // flags
  [-7.5, 7.5].forEach((x) => {
    hall.add(cyl(0.04, 0.05, 3.2, MAT.darkMetal, x, 8.4, 1, 6));
    const flagShape = new THREE.Shape();
    flagShape.moveTo(0, 0); flagShape.lineTo(1.5, -0.3); flagShape.lineTo(0, -0.65); flagShape.closePath();
    const flag = new THREE.Mesh(new THREE.ShapeGeometry(flagShape), std(0xff4d94, { roughness: 0.8, side: THREE.DoubleSide }));
    flag.position.set(x, 9.9, 1);
    hall.add(flag);
  });
  g.add(hall);
  // flower pillars flanking the driveway
  [-7.6, 7.6].forEach((x) => {
    for (let i = 0; i < 4; i++) {
      g.add(sph(0.55 - i * 0.05, i % 2 ? MAT.pink : MAT.cream, x, 0.5 + i * 0.85, 1.5 + (i % 2) * 0.5, 10, 8));
    }
  });
  return g;
}

export function createBannerPole() {
  const g = new THREE.Group();
  g.add(cyl(0.06, 0.08, 5.2, MAT.darkMetal, 0, 2.6, 0, 8));
  g.add(sph(0.12, MAT.gold, 0, 5.3, 0, 8, 8));
  const flag = new THREE.Mesh(
    new THREE.PlaneGeometry(0.85, 2.5),
    new THREE.MeshStandardMaterial({ map: bannerTexture(), roughness: 0.85, side: THREE.DoubleSide })
  );
  flag.position.set(0.48, 3.9, 0);
  flag.castShadow = true;
  g.add(flag);
  return g;
}
