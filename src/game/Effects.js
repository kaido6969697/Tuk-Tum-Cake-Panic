/**
 * Effects — pooled particles and one-shot props, all procedural:
 *   exhaust puffs, dust bursts, horn rings, confetti (instanced),
 *   and dropped cake tiers that tumble, bounce and splat on the road.
 * Nothing here allocates per-frame in steady state (pools are reused).
 */
import * as THREE from 'three';

const TIER_RADII = [0.64, 0.51, 0.39];

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.time = 0;
    this.#makePuffPool();
    this.#makeConfetti();
    this.#makeRings();
    this.droppedTiers = [];
  }

  /* -------------------------------------------------------------- puffs */
  #makePuffPool() {
    this.puffs = [];
    const geo = new THREE.SphereGeometry(1, 8, 6);
    for (let i = 0; i < 70; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.puffs.push({
        mesh, active: false, vel: new THREE.Vector3(),
        life: 0, maxLife: 1, startScale: 0.2, endScale: 0.5, opacity: 0.4, gravity: 0,
      });
    }
  }

  spawnPuff(pos, { color = 0xdddddd, size = 0.25, grow = 0.6, life = 0.8, vel = new THREE.Vector3(), opacity = 0.4, gravity = 0 } = {}) {
    const p = this.puffs.find((x) => !x.active) || this.puffs[0];
    p.active = true;
    p.life = 0; p.maxLife = life;
    p.startScale = size; p.endScale = size + grow; p.opacity = opacity; p.gravity = gravity;
    p.vel.copy(vel);
    p.mesh.visible = true;
    p.mesh.position.copy(pos);
    p.mesh.material.color.setHex(color);
    p.mesh.material.opacity = opacity;
    p.mesh.scale.setScalar(size);
  }

  dustBurst(pos, count = 10, color = 0xcbb593) {
    for (let i = 0; i < count; i++) {
      const vel = new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 2 + 0.5, (Math.random() - 0.5) * 3);
      this.spawnPuff(pos, { color, size: 0.18 + Math.random() * 0.2, grow: 0.7, life: 0.6 + Math.random() * 0.5, vel, opacity: 0.55 });
    }
  }

  /* ----------------------------------------------------------- confetti */
  #makeConfetti() {
    this.confettiCount = 280;
    const geo = new THREE.PlaneGeometry(0.2, 0.13);
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, vertexColors: false });
    this.confettiMesh = new THREE.InstancedMesh(geo, mat, this.confettiCount);
    this.confettiMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.confettiMesh.visible = false;
    this.confettiMesh.frustumCulled = false;
    const colors = [0xff5d8f, 0xffd23e, 0x38b6ff, 0x63d471, 0xff8c1a, 0xffffff, 0xc77dff];
    this.confetti = [];
    const c = new THREE.Color();
    for (let i = 0; i < this.confettiCount; i++) {
      c.setHex(colors[i % colors.length]);
      this.confettiMesh.setColorAt(i, c);
      this.confetti.push({
        active: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(),
        rot: new THREE.Euler(), spin: new THREE.Vector3(), life: 0, maxLife: 4, phase: Math.random() * 10,
      });
    }
    if (this.confettiMesh.instanceColor) this.confettiMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.confettiMesh);
  }

  confettiBurst(origin, count = 160, spread = 7) {
    let spawned = 0;
    for (const p of this.confetti) {
      if (spawned >= count) break;
      if (p.active) continue;
      p.active = true;
      p.life = 0;
      p.maxLife = 3 + Math.random() * 1.6;
      p.pos.copy(origin).add(new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.5, (Math.random() - 0.5) * 2));
      p.vel.set((Math.random() - 0.5) * spread, 6 + Math.random() * 6, (Math.random() - 0.5) * spread);
      p.rot.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      p.spin.set((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
      spawned++;
    }
    this.confettiMesh.visible = true;
  }

  /* --------------------------------------------------------- horn rings */
  #makeRings() {
    this.rings = [];
    const geo = new THREE.RingGeometry(0.82, 1.0, 32);
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffd23e, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.rings.push({ mesh, active: false, life: 0, maxLife: 0.45 });
    }
  }

  hornRing(pos, forward) {
    const r = this.rings.find((x) => !x.active) || this.rings[0];
    r.active = true; r.life = 0;
    r.mesh.visible = true;
    r.mesh.position.copy(pos).addScaledVector(forward, 0.6);
    r.mesh.position.y = Math.max(1.1, r.mesh.position.y);
    r.mesh.lookAt(new THREE.Vector3().copy(r.mesh.position).add(forward));
    r.mesh.scale.setScalar(0.4);
    r.mesh.material.opacity = 0.85;
  }

  /* ----------------------------------------------------- dropped tiers */
  /**
   * Clone a cake tier into the world as tumbling debris.
   * @param {{worldPos:Vector3, worldQuat:Quaternion, index:number}} info
   * @param {THREE.Group} sourceTier the (now hidden) tier inside the cake
   * @param {Vector3} velocity world velocity (vehicle motion + fling)
   */
  spawnDroppedTier(sourceTier, info, velocity) {
    const mesh = sourceTier.clone(true);
    mesh.visible = true;
    mesh.position.copy(info.worldPos);
    mesh.quaternion.copy(info.worldQuat);
    mesh.traverse((o) => { o.castShadow = true; });
    this.scene.add(mesh);
    this.droppedTiers.push({
      mesh,
      vel: velocity.clone(),
      angVel: new THREE.Vector3(
        (Math.random() - 0.5) * 4 + velocity.z * 0.4,
        (Math.random() - 0.5) * 5,
        (Math.random() - 0.5) * 4 - velocity.x * 0.4
      ),
      index: info.index,
      landed: false,
      restY: 0.35,
    });
  }

  #makeSplat(pos, index) {
    const r = (TIER_RADII[index] || 0.5) * 1.5;
    const g = new THREE.Group();
    const pink = new THREE.Mesh(
      new THREE.CircleGeometry(r, 18),
      new THREE.MeshStandardMaterial({ color: 0xff5d8f, roughness: 0.4, transparent: true, opacity: 0.9 })
    );
    pink.rotation.x = -Math.PI / 2;
    pink.scale.set(1, 0.75, 1);
    g.add(pink);
    const cream = new THREE.Mesh(
      new THREE.CircleGeometry(r * 0.55, 14),
      new THREE.MeshStandardMaterial({ color: 0xfff6e8, roughness: 0.5, transparent: true, opacity: 0.9 })
    );
    cream.rotation.x = -Math.PI / 2;
    cream.position.set(r * 0.3, 0.005, r * 0.2);
    g.add(cream);
    g.position.set(pos.x, 0.06, pos.z);
    this.scene.add(g);
    return g;
  }

  /* --------------------------------------------------------------- misc */
  clearRun() {
    for (const d of this.droppedTiers) {
      this.scene.remove(d.mesh);
      if (d.splat) this.scene.remove(d.splat);
    }
    this.droppedTiers = [];
    for (const p of this.puffs) { p.active = false; p.mesh.visible = false; }
    for (const r of this.rings) { r.active = false; r.mesh.visible = false; }
    for (const c of this.confetti) c.active = false;
    this.confettiMesh.visible = false;
  }

  update(dt) {
    if (dt <= 0) return;
    this.time += dt;

    // puffs
    for (const p of this.puffs) {
      if (!p.active) continue;
      p.life += dt;
      const t = p.life / p.maxLife;
      if (t >= 1) { p.active = false; p.mesh.visible = false; continue; }
      p.vel.y += p.gravity * dt;
      p.vel.multiplyScalar(Math.max(0, 1 - dt * 1.5));
      p.mesh.position.addScaledVector(p.vel, dt);
      const s = p.startScale + (p.endScale - p.startScale) * t;
      p.mesh.scale.setScalar(s);
      p.mesh.material.opacity = p.opacity * (1 - t);
    }

    // horn rings expand + fade
    for (const r of this.rings) {
      if (!r.active) continue;
      r.life += dt;
      const t = r.life / r.maxLife;
      if (t >= 1) { r.active = false; r.mesh.visible = false; continue; }
      r.mesh.scale.setScalar(0.4 + t * 3.6);
      r.mesh.material.opacity = 0.85 * (1 - t);
    }

    // dropped tiers tumble / bounce / splat
    for (const d of this.droppedTiers) {
      if (d.landed) continue;
      d.vel.y -= 12 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.rotation.x += d.angVel.x * dt;
      d.mesh.rotation.y += d.angVel.y * dt;
      d.mesh.rotation.z += d.angVel.z * dt;
      const ground = d.restY;
      if (d.mesh.position.y <= ground && d.vel.y < 0) {
        if (Math.abs(d.vel.y) > 2.2) {
          // bounce once with crumbs
          d.vel.y *= -0.35;
          d.vel.x *= 0.6; d.vel.z *= 0.6;
          d.angVel.multiplyScalar(0.55);
          d.mesh.position.y = ground;
          this.#crumbs(d.mesh.position, d.index);
        } else {
          d.landed = true;
          d.mesh.position.y = ground;
          d.mesh.scale.y = 0.6; // squash!
          d.splat = this.#makeSplat(d.mesh.position, d.index);
          this.#crumbs(d.mesh.position, d.index, 10);
        }
      }
      if (d.mesh.position.y < -2) { d.landed = true; d.mesh.position.y = ground; }
    }

    // confetti
    let anyConfetti = false;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < this.confetti.length; i++) {
      const p = this.confetti[i];
      if (!p.active) { dummy.scale.setScalar(0.0001); dummy.updateMatrix(); this.confettiMesh.setMatrixAt(i, dummy.matrix); continue; }
      anyConfetti = true;
      p.life += dt;
      const t = p.life / p.maxLife;
      if (t >= 1) {
        p.active = false;
        dummy.scale.setScalar(0.0001); dummy.updateMatrix(); this.confettiMesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      p.vel.y -= 4.5 * dt;
      p.vel.multiplyScalar(Math.max(0, 1 - dt * 0.9));
      p.pos.addScaledVector(p.vel, dt);
      p.pos.x += Math.sin(this.time * 3 + p.phase) * dt * 1.6; // flutter
      if (p.pos.y < 0.08) { p.pos.y = 0.08; p.vel.set(0, 0, 0); p.spin.set(0, 0, 0); }
      p.rot.x += p.spin.x * dt; p.rot.y += p.spin.y * dt; p.rot.z += p.spin.z * dt;
      dummy.position.copy(p.pos);
      dummy.rotation.copy(p.rot);
      const fade = t > 0.85 ? (1 - t) / 0.15 : 1;
      dummy.scale.setScalar(Math.max(0.001, fade));
      dummy.updateMatrix();
      this.confettiMesh.setMatrixAt(i, dummy.matrix);
    }
    this.confettiMesh.instanceMatrix.needsUpdate = true;
    this.confettiMesh.visible = anyConfetti;
  }

  #crumbs(pos, index, count = 7) {
    const cols = [0xff5d8f, 0xfff6e8, 0xff8fb5];
    for (let i = 0; i < count; i++) {
      const p = pos.clone();
      p.y += 0.25;
      this.spawnPuff(p, {
        color: cols[i % cols.length],
        size: 0.07 + Math.random() * 0.08,
        grow: 0.15, life: 0.5 + Math.random() * 0.3,
        vel: new THREE.Vector3((Math.random() - 0.5) * 4, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 4),
        opacity: 0.95, gravity: -9,
      });
    }
    void index;
  }
}
