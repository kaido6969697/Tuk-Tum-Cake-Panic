/**
 * Level.js — builds the one short road from the start line to the wedding
 * venue, plus the three obstacles and all scenery (all from primitives).
 *
 * Layout (road runs along -Z, vehicle starts at z ≈ 8 facing -Z):
 *   start line ............ z = 2
 *   🐄 cow crossing ........ z = -150
 *   🕳️ pothole ............. z = -285, x = +2.2
 *   speed bump ............. z = -430 (full width)
 *   wedding venue gate ..... z = -640  (finish line)
 * Total drivable length ≈ 650 m → about 60–90 s at tuk-tuk speeds.
 */
import * as THREE from 'three';
import {
  MAT, makeRng, roadTexture, grassTexture, checkerTexture,
  createCow, createTree, createHouse, createLampPost, createFlowerBush,
  createSpeedBump, createPothole, createWarningSign, createTrafficCone,
  createVenue, createBannerPole, createCloud,
} from './models.js';
import { STRINGS } from '../strings.js';

export const LEVEL = {
  roadLength: 700,
  roadHalfWidth: 6.5,
  fenceX: 10.2,
  startZ: 8,
  finishZ: -640,
  cowZ: -150,
  pothole: { x: 2.2, z: -285, radius: 2.1 },
  bumpZ: -430,
};

/** Ground height under the wheels (speed bump hump + pothole dip). */
export function getGroundHeight(x, z) {
  let h = 0;
  // speed bump: smooth gaussian hump across the road
  const bx = Math.abs(x);
  if (bx < 7.4) {
    const edge = 1 - THREE.MathUtils.smoothstep(bx, 6.2, 7.4);
    const dz = (z - LEVEL.bumpZ) / 1.15;
    h += 0.42 * Math.exp(-dz * dz) * edge;
  }
  // pothole: smooth crater dip
  const dx = x - LEVEL.pothole.x;
  const dzp = z - LEVEL.pothole.z;
  const d = Math.sqrt(dx * dx + dzp * dzp);
  const R = LEVEL.pothole.radius * 1.25;
  if (d < R) {
    const t = d / R;
    h -= 0.42 * (0.5 + 0.5 * Math.cos(t * Math.PI));
  }
  return h;
}

function shadowed(mesh) { mesh.castShadow = true; mesh.receiveShadow = true; return mesh; }

export class Level {
  constructor(scene) {
    this.scene = scene;
    this.rng = makeRng(20261223);
    this.clouds = [];
    this.cowState = {
      x: -6, dir: 1, speed: 1.1, pauseTimer: 0, graze: false,
      scaredTimer: 0, hopY: 0, hopV: 0, walkPhase: 0, faceYaw: 0,
    };
    this.cowSpeedScale = 1;
    this.build();
  }

  build() {
    const rng = this.rng;
    const S = LEVEL;
    const world = new THREE.Group();
    this.scene.add(world);
    this.world = world;

    /* ---- ground ---- */
    const grassTex = grassTexture();
    grassTex.repeat.set(24, 90);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 800),
      new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.02, -330);
    ground.receiveShadow = true;
    world.add(ground);

    // a glimmer of sea far on the right, like the poster
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(70, 800), new THREE.MeshStandardMaterial({ color: 0x2fa8d8, roughness: 0.35, metalness: 0.1 }));
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(95, 0.0, -330);
    world.add(sea);

    /* ---- road ---- */
    const roadTex = roadTexture();
    roadTex.repeat.set(2, 110);
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(S.roadHalfWidth * 2, 720),
      new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.95 })
    );
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.02, -330);
    road.receiveShadow = true;
    world.add(road);

    // centre dashes + edge lines (instanced = 2 draw calls total)
    const dashGeo = new THREE.BoxGeometry(0.3, 0.045, 2.4);
    const dashMat = new THREE.MeshStandardMaterial({ color: 0xffe27a, roughness: 0.8 });
    const dashCount = Math.floor(650 / 7);
    const dashes = new THREE.InstancedMesh(dashGeo, dashMat, dashCount);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < dashCount; i++) {
      m4.makeTranslation(0, 0.05, 4 - i * 7);
      dashes.setMatrixAt(i, m4);
    }
    dashes.receiveShadow = true;
    world.add(dashes);

    const edgeGeo = new THREE.BoxGeometry(0.28, 0.04, 34);
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0xf5f7fa, roughness: 0.8 });
    const edgeSegs = 20;
    const edges = new THREE.InstancedMesh(edgeGeo, edgeMat, edgeSegs * 2);
    let ei = 0;
    for (let i = 0; i < edgeSegs; i++) {
      [-6.05, 6.05].forEach((x) => {
        m4.makeTranslation(x, 0.045, 10 - i * 34 - 17);
        edges.setMatrixAt(ei++, m4);
      });
    }
    edges.receiveShadow = true;
    world.add(edges);

    // start + finish checker strips
    const checkerMat = new THREE.MeshStandardMaterial({ map: checkerTexture(), roughness: 0.8 });
    const startLine = new THREE.Mesh(new THREE.PlaneGeometry(13, 2.2), checkerMat);
    startLine.rotation.x = -Math.PI / 2;
    startLine.position.set(0, 0.045, 2);
    startLine.receiveShadow = true;
    world.add(startLine);
    const finishLine = startLine.clone();
    finishLine.position.set(0, 0.045, S.finishZ + 1);
    world.add(finishLine);

    /* ---- sidewalks ---- */
    const walkGeo = new THREE.BoxGeometry(1, 1, 1);
    const walkMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c3, roughness: 1 });
    const walkSegs = 19;
    const walks = new THREE.InstancedMesh(walkGeo, walkMat, walkSegs * 2);
    let wi = 0;
    for (let i = 0; i < walkSegs; i++) {
      [-7.55, 7.55].forEach((x) => {
        m4.compose(new THREE.Vector3(x, 0.07, 8 - i * 36 - 18), new THREE.Quaternion(), new THREE.Vector3(1.7, 0.14, 36));
        walks.setMatrixAt(wi++, m4);
      });
    }
    walks.receiveShadow = true;
    world.add(walks);

    /* ---- fences at |x| = fenceX (also the soft driving boundary) ---- */
    const postGeo = new THREE.BoxGeometry(0.16, 1.15, 0.16);
    const fenceMat = new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 1 });
    const postSpacing = 4;
    const postCount = Math.floor(660 / postSpacing) * 2;
    const posts = new THREE.InstancedMesh(postGeo, fenceMat, postCount);
    let pi = 0;
    for (let z = 10; z > -650; z -= postSpacing) {
      [-S.fenceX, S.fenceX].forEach((x) => {
        m4.makeTranslation(x, 0.57, z);
        posts.setMatrixAt(pi++, m4);
      });
    }
    posts.count = pi;
    posts.castShadow = true;
    world.add(posts);
    const railGeo = new THREE.BoxGeometry(1, 1, 1);
    const railSegs = 17;
    const rails = new THREE.InstancedMesh(railGeo, fenceMat, railSegs * 2 * 2);
    let ri = 0;
    for (let i = 0; i < railSegs; i++) {
      [-S.fenceX, S.fenceX].forEach((x) => {
        [0.62, 0.98].forEach((y) => {
          m4.compose(new THREE.Vector3(x, y, 6 - i * 40 - 20), new THREE.Quaternion(), new THREE.Vector3(0.07, 0.1, 40));
          rails.setMatrixAt(ri++, m4);
        });
      });
    }
    rails.count = ri;
    world.add(rails);

    /* ---- scenery chunks: toggled by distance in update() so a phone
       only draws the ~300 m around the tuk-tuk, not all 650 m ---- */
    this.chunks = [];
    for (let i = 0; i < 9; i++) {
      const g = new THREE.Group();
      world.add(g);
      this.chunks.push({ group: g, zHi: 25 - i * 85, zLo: 25 - (i + 1) * 85 });
    }
    this.addScenery = (obj) => {
      const idx = THREE.MathUtils.clamp(Math.floor((25 - obj.position.z) / 85), 0, 8);
      this.chunks[idx].group.add(obj);
    };

    /* ---- trees, houses, lamps, bushes ---- */
    for (let z = 14; z > -640; z -= 22 + rng() * 8) {
      const side = rng() > 0.5 ? 1 : -1;
      const tree = createTree(rng, rng() > 0.75);
      tree.position.set(side * (13 + rng() * 9), 0, z + (rng() - 0.5) * 6);
      tree.rotation.y = rng() * Math.PI * 2;
      const s = 0.85 + rng() * 0.5;
      tree.scale.setScalar(s);
      this.addScenery(tree);
      if (rng() > 0.68) {
        const tree2 = createTree(rng);
        tree2.position.set(-side * (14 + rng() * 8), 0, z - 6 - rng() * 6);
        tree2.scale.setScalar(0.8 + rng() * 0.45);
        this.addScenery(tree2);
      }
    }
    for (let z = -25; z > -630; z -= 62 + rng() * 22) {
      const side = rng() > 0.5 ? 1 : -1;
      const house = createHouse(rng);
      house.position.set(side * (19 + rng() * 5), 0, z);
      house.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      this.addScenery(house);
      const house2 = createHouse(rng);
      house2.position.set(-side * (20 + rng() * 5), 0, z - 26 - rng() * 10);
      house2.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      this.addScenery(house2);
    }
    for (let z = -8; z > -640; z -= 42) {
      const side = (Math.round(z / 42) % 2 === 0) ? 1 : -1;
      const lamp = createLampPost();
      lamp.position.set(side * 8.6, 0, z);
      this.addScenery(lamp);
    }
    for (let z = 6; z > -640; z -= 26 + rng() * 8) {
      const side = rng() > 0.5 ? 1 : -1;
      const bush = createFlowerBush(rng);
      bush.position.set(side * (8.4 + rng() * 1.2), 0, z);
      this.addScenery(bush);
    }
    // distant green hills + mountains
    for (let i = 0; i < 9; i++) {
      const hill = new THREE.Mesh(new THREE.SphereGeometry(16 + rng() * 16, 12, 8), new THREE.MeshStandardMaterial({ color: 0x4da653, roughness: 1, flatShading: true }));
      hill.scale.y = 0.42;
      hill.position.set((rng() > 0.5 ? 1 : -1) * (48 + rng() * 30), -2, -40 - i * 78 - rng() * 30);
      world.add(hill);
    }
    for (let i = 0; i < 4; i++) {
      const mt = new THREE.Mesh(new THREE.ConeGeometry(20 + rng() * 10, 26 + rng() * 12, 7), new THREE.MeshStandardMaterial({ color: 0x7d9bb3, roughness: 1, flatShading: true }));
      mt.position.set(-70 - rng() * 25, 8, -180 - i * 150);
      world.add(mt);
    }

    /* ---- clouds ---- */
    for (let i = 0; i < 6; i++) {
      const cloud = createCloud(rng);
      cloud.position.set((rng() - 0.5) * 160, 34 + rng() * 16, 30 - rng() * 620);
      cloud.scale.setScalar(1.4 + rng() * 1.2);
      world.add(cloud);
      this.clouds.push(cloud);
    }

    /* ---- wedding banners along the last stretch + at the start ---- */
    for (let i = 0; i < 7; i++) {
      const side = i % 2 ? 1 : -1;
      const pole = createBannerPole();
      pole.position.set(side * 8.2, 0, -500 - i * 20);
      pole.rotation.y = side > 0 ? Math.PI : 0;
      this.addScenery(pole);
    }
    [-8.2, 8.2].forEach((x) => {
      const pole = createBannerPole();
      pole.position.set(x, 0, 16);
      this.addScenery(pole);
    });

    /* ---- obstacle 1: the cow ---- */
    this.cow = createCow();
    this.cow.position.set(this.cowState.x, 0, S.cowZ);
    world.add(this.cow);

    /* ---- obstacle 2: the pothole (+ cones & warning sign) ---- */
    const pothole = createPothole(S.pothole.radius);
    pothole.position.set(S.pothole.x, 0, S.pothole.z);
    world.add(pothole);
    const potSign = createWarningSign(STRINGS.signs.pothole);
    potSign.position.set(-7.9, 0, S.pothole.z + 15);
    potSign.rotation.y = 0.25;
    this.addScenery(potSign);
    [[S.pothole.x - 3.4, S.pothole.z + 3.6], [S.pothole.x + 3.3, S.pothole.z - 3.2], [S.pothole.x - 3.2, S.pothole.z - 3.6]].forEach(([x, z]) => {
      const cone = createTrafficCone();
      cone.position.set(x, 0, z);
      this.addScenery(cone);
    });

    /* ---- obstacle 3: the speed bump (+ sign) ---- */
    const bump = createSpeedBump(S.roadHalfWidth * 2);
    bump.position.set(0, 0.03, S.bumpZ);
    world.add(bump);
    const bumpSign = createWarningSign(STRINGS.signs.bump);
    bumpSign.position.set(7.9, 0, S.bumpZ + 16);
    bumpSign.rotation.y = -0.25;
    this.addScenery(bumpSign);

    /* ---- cow warning sign ---- */
    const cowSign = createWarningSign(STRINGS.signs.cow);
    cowSign.position.set(-7.9, 0, S.cowZ + 16);
    cowSign.rotation.y = 0.25;
    this.addScenery(cowSign);

    /* ---- the wedding venue ---- */
    this.venue = createVenue();
    this.venue.position.set(0, 0, S.finishZ);
    this.addScenery(this.venue);

    // confetti-cannon crates by the gate
    [-7.4, 7.4].forEach((x) => {
      const crate = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), MAT.wood));
      crate.position.set(x, 0.45, S.finishZ + 2.5);
      this.addScenery(crate);
      const cone = createTrafficCone();
      cone.position.set(x * 0.82, 0, S.finishZ + 4.5);
      this.addScenery(cone);
    });

    // Perf: tiny meshes (flowers, garland, fruit) don't need to cast shadows.
    world.traverse((o) => {
      if (o.isMesh && o.castShadow && o.geometry) {
        o.geometry.computeBoundingSphere();
        const r = o.geometry.boundingSphere ? o.geometry.boundingSphere.radius : 999;
        if (r < 0.16) o.castShadow = false;
      }
    });
  }

  /** Reset cow behaviour for a fresh run. difficulty: 0 = level 1. */
  resetCow(difficulty = 0) {
    this.cowSpeedScale = 1 + difficulty * 0.3;
    const c = this.cowState;
    c.x = -6; c.dir = 1; c.pauseTimer = 0; c.graze = false;
    c.scaredTimer = 0; c.hopY = 0; c.hopV = 0; c.walkPhase = 0; c.faceYaw = 0;
    this.cow.position.set(c.x, 0, LEVEL.cowZ);
    this.cow.rotation.y = 0;
  }

  /** Horn scare: cow jumps and hurries to the nearest road edge. */
  scareCow() {
    const c = this.cowState;
    if (c.scaredTimer > 0) return;
    c.scaredTimer = 2.2;
    c.dir = c.x >= 0 ? 1 : -1;
    c.graze = false;
    c.pauseTimer = 0;
    if (c.hopY <= 0.01) c.hopV = 3.4; // startled little jump
  }

  get cowPosition() {
    return this.cow.position;
  }

  update(dt, t, vehicleZ = LEVEL.startZ) {
    // show only scenery chunks near the vehicle (fog hides the rest anyway)
    if (this.chunks) {
      for (const c of this.chunks) {
        c.group.visible = c.zLo < vehicleZ + 55 && c.zHi > vehicleZ - 285;
      }
    }
    this.#updateCow(dt, t);
    // drifting clouds
    for (const cloud of this.clouds) {
      cloud.position.x += dt * 0.7;
      if (cloud.position.x > 110) cloud.position.x = -110;
    }
  }

  #updateCow(dt, t) {
    const c = this.cowState;
    const cow = this.cow;
    if (!cow) return;
    const moving = c.pauseTimer <= 0;

    if (c.scaredTimer > 0) {
      c.scaredTimer -= dt;
      c.x += c.dir * 4.3 * this.cowSpeedScale * dt;
      if (Math.abs(c.x) > 7.6) { c.scaredTimer = 0; c.pauseTimer = 1.6; c.graze = true; }
    } else if (c.pauseTimer > 0) {
      c.pauseTimer -= dt;
      if (c.pauseTimer <= 0) c.graze = false;
    } else {
      c.x += c.dir * c.speed * this.cowSpeedScale * dt;
      if (Math.abs(c.x) > 7.2) {
        c.dir *= -1;
        c.pauseTimer = 0.9 + Math.random() * 1.4;
        c.graze = true;
      }
    }

    // hop physics (the startled jump)
    if (c.hopV !== 0 || c.hopY > 0) {
      c.hopV -= 9.8 * dt;
      c.hopY += c.hopV * dt;
      if (c.hopY <= 0) { c.hopY = 0; c.hopV = 0; }
    }

    const speedNow = moving && c.pauseTimer <= 0 ? (c.scaredTimer > 0 ? 4.3 : c.speed) : 0;
    if (speedNow > 0) c.walkPhase += dt * (2.2 + speedNow * 1.6);

    cow.position.set(c.x, c.hopY, LEVEL.cowZ);

    // face travel direction (model faces +X; yaw π faces -X)
    const targetYaw = c.dir > 0 ? 0 : Math.PI;
    let d = targetYaw - c.faceYaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    c.faceYaw += d * Math.min(1, dt * 5);
    cow.rotation.y = c.faceYaw;

    const u = cow.userData;
    const swing = Math.min(1, speedNow / 2) * 0.5;
    for (const leg of u.legs) {
      leg.rotation.z = Math.sin(c.walkPhase + leg.userData.phase) * swing;
    }
    // body bob + breathing
    u.bodyGroup.position.y = speedNow > 0 ? Math.abs(Math.sin(c.walkPhase)) * 0.06 : Math.sin(t * 1.6) * 0.015;
    u.bodyGroup.rotation.z = speedNow > 0 ? Math.sin(c.walkPhase) * 0.03 : 0;
    // head: graze (down) or look around (up, chewing)
    const headTarget = c.graze ? -0.62 : Math.sin(t * 0.7) * 0.08 - 0.05;
    u.head.rotation.z += (headTarget - u.head.rotation.z) * Math.min(1, dt * 3);
    if (!c.graze) u.head.rotation.x = Math.sin(t * 2.3) * 0.06; // chewing side-to-side
    // tail swishes happily
    u.tail.rotation.x = Math.sin(t * 2.6 + c.x) * 0.4;
    u.tail.rotation.z = Math.sin(t * 1.7) * 0.15;
  }
}
