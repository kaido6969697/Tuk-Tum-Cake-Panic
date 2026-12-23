/**
 * VehicleController — custom arcade tuk-tuk physics. Deliberately bouncy
 * and forgiving: no wheels-grip matrices, just a friendly kinematic model
 * that feels great with a keyboard or thumbs.
 *
 * World axes: the road runs along -Z. `yaw` is the model's Y rotation
 * (model faces +Z locally), so facing down the road means yaw = π.
 *
 * It reads ONLY the shared InputState (steer/gas/brake). The horn is read
 * by Game so it can scare the cow / play the sound; steering, gas and
 * brake are separate future "players" in multiplayer, all merged upstream.
 *
 * Exposes per-frame signals the cake needs:
 *   longAccel (m/s²), latAccel (m/s²), speed, offRoad (0..1)
 * and events via callbacks: onBumpHit(strength), onPotholeHit(strength),
 * onFenceHit(), onCowHit() — Game turns those into cake impulses/sounds.
 */
import * as THREE from 'three';
import { LEVEL, getGroundHeight } from '../world/Level.js';

const MAX_FORWARD = 12.5;   // m/s ≈ 45 km/h — tuk-tuk pace; full-gas run ≈ 55 s, careful run 60–90 s
const MAX_REVERSE = -4.5;
const ENGINE_ACCEL = 8.5;
const BRAKE_DECEL = 11;
const REVERSE_ACCEL = 5;

export class VehicleController {
  constructor(tukGroup, input, callbacks = {}) {
    this.group = tukGroup;
    this.input = input;
    this.cb = callbacks;
    this.body = tukGroup.userData.bodyGroup;
    this.frontFork = tukGroup.userData.frontFork;
    this.wheels = [tukGroup.userData.frontWheel, tukGroup.userData.rearL, tukGroup.userData.rearR];
    this.driverHead = tukGroup.userData.driverHead;
    this.reset();
  }

  reset() {
    this.pos = new THREE.Vector3(0, 0, LEVEL.startZ);
    this.yaw = Math.PI; // face -Z, down the road
    this.speed = 0;
    this.steerSmooth = 0;
    this.longAccel = 0;
    this.latAccel = 0;
    this.prevSpeed = 0;
    this.yawRate = 0;
    // bounce spring for body height (bumps/potholes/cow thumps)
    this.bounceY = 0;
    this.bounceV = 0;
    this.bodyPitch = 0;
    this.bodyRoll = 0;
    this.offRoad = 0;
    this.wheelSpin = 0;
    // obstacle trigger memory (so each bump/pothole fires once per crossing)
    this.bumpArmed = true;
    this.potholeArmed = true;
    this.fenceCooldown = 0;
    this.wasHornNearCow = false;
    this.#syncMesh(0, true);
  }

  get speedKmh() { return Math.abs(this.speed) * 3.6; }
  get forward() {
    return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  /** Scripted jolt: bounce spring kick + callback. strength 0..1.5 */
  jolt(strength, kind) {
    this.bounceV += strength * 3.2;
    if (kind === 'bump') this.cb.onBumpHit?.(strength);
    else if (kind === 'pothole') this.cb.onPotholeHit?.(strength);
  }

  update(dt) {
    if (dt <= 0) return;
    const input = this.input;
    const gas = input.gas;
    const brake = input.brake;
    const steerTarget = input.steer; // -1 left .. +1 right

    // smooth steering so tap-tap steering doesn't snap the cake off
    this.steerSmooth += (steerTarget - this.steerSmooth) * Math.min(1, dt * 7);
    const steer = this.steerSmooth;

    this.prevSpeed = this.speed;
    const prevYawRate = this.yawRate;

    /* ---- longitudinal ---- */
    if (gas > 0) {
      const taper = Math.max(0, 1 - this.speed / MAX_FORWARD);
      this.speed += ENGINE_ACCEL * gas * (0.35 + 0.65 * taper) * dt;
    }
    if (brake > 0) {
      if (this.speed > 0.2) {
        this.speed -= BRAKE_DECEL * brake * dt; // brake
      } else {
        this.speed -= REVERSE_ACCEL * brake * (1 - Math.abs(this.speed) / Math.abs(MAX_REVERSE)) * dt; // reverse
      }
    }
    // drag + rolling resistance (stronger off-road)
    const onRoad = Math.abs(this.pos.x) <= LEVEL.roadHalfWidth + 0.4;
    this.offRoad = THREE.MathUtils.damp(this.offRoad, onRoad ? 0 : 1, 4, dt);
    const drag = 0.22 + this.offRoad * 1.1;
    this.speed -= this.speed * drag * dt * 0.6;
    if (gas === 0 && brake === 0) this.speed -= this.speed * 0.7 * dt;
    this.speed = THREE.MathUtils.clamp(this.speed, MAX_REVERSE, MAX_FORWARD);
    if (Math.abs(this.speed) < 0.02 && gas === 0 && brake === 0) this.speed = 0;

    /* ---- steering (arcade bicycle-ish) ---- */
    const speedAbs = Math.abs(this.speed);
    const steerAuthority = THREE.MathUtils.clamp(speedAbs / 5, 0, 1);
    // yaw rate from speed (so reversing steers backwards naturally)
    let yawRate = -steer * steerAuthority * (0.32 + 0.5 * Math.min(speedAbs / 14, 1)) * (this.speed < 0 ? -1 : 1) * Math.min(speedAbs, 6) * 0.28;
    // the formula above: at 14 m/s full lock ≈ 0.9 rad/s; gentle at low speed
    yawRate = THREE.MathUtils.clamp(yawRate, -0.95, 0.95);
    this.yawRate = yawRate;
    this.yaw += yawRate * dt;

    /* ---- integrate position ---- */
    const fwd = this.forward;
    this.pos.addScaledVector(fwd, this.speed * dt);

    // accelerations for the cake (smoothed a little)
    const rawLong = dt > 0 ? (this.speed - this.prevSpeed) / dt : 0;
    this.longAccel = THREE.MathUtils.damp(this.longAccel, rawLong, 10, dt);
    const latRaw = this.yawRate * this.speed; // metres/s² toward turn centre
    this.latAccel = THREE.MathUtils.damp(this.latAccel, -latRaw, 8, dt);

    /* ---- world bounds: fences are soft walls with a scrape ---- */
    this.fenceCooldown = Math.max(0, this.fenceCooldown - dt);
    const limit = LEVEL.fenceX - 0.9;
    if (Math.abs(this.pos.x) > limit) {
      this.pos.x = Math.sign(this.pos.x) * limit;
      if (this.fenceCooldown <= 0 && speedAbs > 3) {
        this.fenceCooldown = 0.8;
        this.cb.onFenceHit?.(Math.min(1, speedAbs / 12));
        this.speed *= 0.55;
        this.bounceV += 1.2;
      }
    }
    // hard stops: behind the start line and beyond the venue
    this.pos.z = THREE.MathUtils.clamp(this.pos.z, LEVEL.finishZ - 12, LEVEL.startZ + 14);

    /* ---- ground following + obstacle triggers ---- */
    const groundY = getGroundHeight(this.pos.x, this.pos.z);
    // bounce spring (under-damped, tuk-tuk boing)
    const bounceAccel = -90 * this.bounceY - 9 * this.bounceV;
    this.bounceV += bounceAccel * dt;
    this.bounceY += this.bounceV * dt;
    this.bounceY = THREE.MathUtils.clamp(this.bounceY, -0.25, 1.1);
    this.pos.y = groundY + Math.max(-0.12, this.bounceY * 0.45);

    this.#checkObstacles(speedAbs);

    /* ---- visuals ---- */
    this.wheelSpin += (this.speed / 0.4) * dt;
    this.#syncMesh(dt);
  }

  #checkObstacles(speedAbs) {
    const z = this.pos.z;
    const x = this.pos.x;

    // speed bump: crossing its line (either direction)
    const bumpCrossDist = 1.0;
    if (this.bumpArmed && Math.abs(z - LEVEL.bumpZ) < bumpCrossDist && Math.abs(x) < 7) {
      this.bumpArmed = false;
      const strength = THREE.MathUtils.clamp(speedAbs / 13, 0.12, 1.25);
      // slow = gentle roll over; fast = airborne cake disaster
      this.bounceV += 1.1 + strength * 2.6;
      this.cb.onBumpHit?.(strength);
    } else if (Math.abs(z - LEVEL.bumpZ) > 5) {
      this.bumpArmed = true;
    }

    // pothole: centre within the crater
    const dx = x - LEVEL.pothole.x;
    const dz = z - LEVEL.pothole.z;
    const d2 = dx * dx + dz * dz;
    const R = LEVEL.pothole.radius * 1.12; // tyres clip it before the centre-line does
    if (this.potholeArmed && d2 < R * R) {
      this.potholeArmed = false;
      const strength = THREE.MathUtils.clamp(speedAbs / 12, 0.1, 1.3);
      this.bounceV -= 1.6 + strength * 1.6; // front wheel drops in…
      this.bounceV += strength * 2.2;       // …then clangs out
      this.speed *= 1 - 0.35 * Math.min(1, strength + 0.25);
      this.cb.onPotholeHit?.(strength);
    } else if (d2 > (LEVEL.pothole.radius * 2) ** 2) {
      this.potholeArmed = true;
    }
  }

  #syncMesh(dt, snap = false) {
    this.group.position.copy(this.pos);
    this.group.rotation.set(0, this.yaw, 0);

    if (snap) {
      this.body.position.set(0, 0, 0);
      this.body.rotation.set(0, 0, 0);
      return;
    }

    // body pitch/roll from ground slope sampled front/back & left/right
    const fwd = this.forward;
    const right = new THREE.Vector3(fwd.z, 0, -fwd.x); // local +X in world (approx)
    const hF = getGroundHeight(this.pos.x + fwd.x * 1.1, this.pos.z + fwd.z * 1.1);
    const hB = getGroundHeight(this.pos.x - fwd.x * 1.1, this.pos.z - fwd.z * 1.1);
    const hL = getGroundHeight(this.pos.x - right.x * 0.8, this.pos.z - right.z * 0.8);
    const hR = getGroundHeight(this.pos.x + right.x * 0.8, this.pos.z + right.z * 0.8);
    const targetPitch = THREE.MathUtils.clamp(Math.atan2(hB - hF, 2.2), -0.3, 0.3);
    const lean = -this.steerSmooth * Math.min(Math.abs(this.speed) / 13, 1) * 0.09; // lean out of corners
    const targetRoll = THREE.MathUtils.clamp(Math.atan2(hL - hR, 1.6) + lean, -0.3, 0.3);
    const k = Math.min(1, dt * 9);
    this.bodyPitch += (targetPitch - this.bodyPitch) * k;
    this.bodyRoll += (targetRoll - this.bodyRoll) * k;

    this.body.rotation.set(this.bodyPitch, 0, this.bodyRoll);
    this.body.position.y = this.bounceY * 0.35 + Math.sin(performance.now() * 0.03) * 0.004 * Math.min(Math.abs(this.speed), 3);

    // wheels spin + front fork steers
    for (const w of this.wheels) w.rotation.x = this.wheelSpin;
    const speed01 = Math.min(Math.abs(this.speed) / 15.5, 1);
    this.frontFork.rotation.y = -this.steerSmooth * 0.38 * (0.35 + 0.65 * (1 - speed01 * 0.5));
    // driver head looks where you're steering (he's nervous about the cake)
    if (this.driverHead) this.driverHead.rotation.y = -this.steerSmooth * 0.35;
  }

  /** Push the vehicle sideways/back after a cow 'kiss'. Returns push dir. */
  cowBump(cowPos) {
    const away = new THREE.Vector3().subVectors(this.pos, cowPos);
    away.y = 0;
    if (away.lengthSq() < 0.001) away.set(0, 0, 1);
    away.normalize();
    this.pos.addScaledVector(away, 1.1);
    this.speed *= 0.25;
    this.bounceV += 2.4;
    return away;
  }
}
