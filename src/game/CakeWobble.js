/**
 * CakeWobble — the star of the show.
 *
 * Each cake tier is a spring-damper (2D: pitch + roll) driven by the
 * tuk-tuk's motion: longitudinal acceleration (gas / braking), lateral
 * acceleration (cornering), plus direct impulses from bumps, potholes
 * and cow collisions. Upper tiers are softer and heavier-driven, so the
 * cake wobbles like jelly with a pleasing lag from tier to tier.
 *
 *   accel = -k·tilt − c·velocity + driveForce
 *
 * If the combined tilt ever exceeds DROP_TILT the top tier falls off
 * (handled by Game, which asks us to popTier()). A short grace period
 * after a drop stops one bad bump from stripping the whole cake.
 */
import * as THREE from 'three';

export const DROP_TILT = 0.70;    // radians of combined tilt that loses a tier
export const WARNING_TILT = 0.45; // HUD starts flashing red past this

// per-tier feel: bottom tier is stiff, top tier flops about
const TIER_FEEL = [
  { stiffness: 52, damping: 7.5, drive: 0.45 },
  { stiffness: 42, damping: 6.0, drive: 0.8 },
  { stiffness: 32, damping: 5.2, drive: 1.2 },
];

export class CakeWobble {
  /**
   * @param {THREE.Group} cakePivot group from createCake() (userData.tiers)
   */
  constructor(cakePivot) {
    this.pivot = cakePivot;
    this.tiers = cakePivot.userData.tiers;
    this.topper = cakePivot.userData.topper;
    this.topperBaseY = this.topper ? this.topper.position.y : 0;
    this.remaining = this.tiers.length;
    this.reset();
  }

  reset() {
    this.remaining = this.tiers.length;
    this.dropCooldown = 0;
    this.worstTilt = 0; // worst tilt across remaining tiers, this frame
    // physics state per tier (bottom..top). Dropped tiers are simply skipped.
    this.state = this.tiers.map((tier) => ({
      tier,
      tiltX: 0, tiltZ: 0, velX: 0, velZ: 0,
      baseY: tier.userData.baseY,
      alive: true,
    }));
    // restore every tier into the cake (in case a previous run dropped some)
    for (const s of this.state) {
      s.tier.visible = true;
      s.tier.position.set(0, s.baseY, 0);
      s.tier.rotation.set(0, 0, 0);
    }
    if (this.topper) {
      this.topper.visible = true;
      this.topper.rotation.set(0, 0, 0);
      this.topper.position.set(0, this.topperBaseY, 0);
    }
    this.pivot.rotation.set(0, 0, 0);
  }

  /**
   * Add an angular-velocity kick to every alive tier (scaled by tier drive).
   * pitchKick: forward/back flop. rollKick: sideways flop.
   */
  impulse(pitchKick, rollKick) {
    for (const s of this.state) {
      if (!s.alive) continue;
      const f = TIER_FEEL[s.tier.userData.index].drive;
      s.velX += pitchKick * f;
      s.velZ += rollKick * f;
    }
  }

  /**
   * @param {number} dt seconds
   * @param {{longAccel:number, latAccel:number, offRoadRumble:number}} drive
   *   longAccel: vehicle forward acceleration m/s² (+ gas, − braking)
   *   latAccel:  vehicle lateral acceleration m/s² (+ turning right)
   * @param {number} time absolute time for rumble noise phase
   * @returns {{dropped:boolean, danger:number}} danger 0..1 for HUD vignette
   */
  update(dt, drive, time) {
    if (dt <= 0) return { dropped: false, danger: 0 };
    this.dropCooldown = Math.max(0, this.dropCooldown - dt);
    this.worstTilt = 0;

    // substep for stability with stiff springs at low fps
    const steps = Math.max(1, Math.min(4, Math.ceil(dt / 0.008)));
    const h = dt / steps;

    for (const s of this.state) {
      if (!s.alive) continue;
      const feel = TIER_FEEL[s.tier.userData.index];
      for (let i = 0; i < steps; i++) {
        // driving forces: braking pitches the cake forward (+tiltX),
        // cornering rolls it outward. The accelerations are clamped so a
        // single emergency brake / swerve is scary but survivable — it
        // takes sustained recklessness (or a bump at speed) to drop a tier.
        const pitchDrive = -THREE.MathUtils.clamp(drive.longAccel, -8, 8) * 1.5 * feel.drive;
        // latAccel is centripetal (+ when turning right); the cake flops
        // OUT of the corner, opposite to it, hence the minus sign.
        const rollDrive = -THREE.MathUtils.clamp(drive.latAccel, -10.5, 10.5) * 1.6 * feel.drive;
        const rumbleX = drive.offRoadRumble * Math.sin(time * 23 + s.tier.userData.index * 2.1) * 26 * feel.drive;
        const rumbleZ = drive.offRoadRumble * Math.cos(time * 19 + s.tier.userData.index * 1.7) * 26 * feel.drive;

        const ax = -feel.stiffness * s.tiltX - feel.damping * s.velX + pitchDrive + rumbleX;
        const az = -feel.stiffness * s.tiltZ - feel.damping * s.velZ + rollDrive + rumbleZ;
        s.velX += ax * h;
        s.velZ += az * h;
        s.tiltX += s.velX * h;
        s.tiltZ += s.velZ * h;
      }
      const tilt = Math.hypot(s.tiltX, s.tiltZ);
      this.worstTilt = Math.max(this.worstTilt, tilt);
    }

    this.#applyVisuals();

    // too much tilt -> the top tier goes overboard
    if (this.worstTilt > DROP_TILT && this.dropCooldown <= 0 && this.remaining > 0) {
      this.#dropTopTier();
      return { dropped: true, danger: 1 };
    }
    const danger = THREE.MathUtils.clamp((this.worstTilt - WARNING_TILT * 0.6) / (DROP_TILT * 0.7), 0, 1);
    return { dropped: false, danger };
  }

  #applyVisuals() {
    for (const s of this.state) {
      if (!s.alive) continue;
      const idx = s.tier.userData.index;
      s.tier.rotation.set(s.tiltX, 0, s.tiltZ);
      // jelly shear: mid/top tiers slide a little toward the lean
      const heightAbove = s.baseY + 0.25;
      s.tier.position.set(
        -Math.sin(s.tiltZ) * heightAbove * 0.35,
        s.baseY - Math.abs(Math.sin(s.tiltX)) * 0.03 * idx,
        Math.sin(s.tiltX) * heightAbove * 0.35
      );
    }
    // the heart topper rides the top alive tier
    const top = [...this.state].reverse().find((s) => s.alive);
    if (top && this.topper) {
      this.topper.rotation.set(top.tiltX * 0.9, 0, top.tiltZ * 0.9);
    }
  }

  #dropTopTier() {
    // find highest alive tier
    let victim = null;
    for (let i = this.state.length - 1; i >= 0; i--) {
      if (this.state[i].alive) { victim = this.state[i]; break; }
    }
    if (!victim) return;
    victim.alive = false;
    this.remaining--;
    this.dropCooldown = 1.4; // grace period: one mistake ≠ whole cake
    // calm the remaining tiers a touch so the drop itself isn't an instant double-drop
    for (const s of this.state) { s.velX *= 0.45; s.velZ *= 0.45; }

    const tierGroup = victim.tier;
    const worldPos = new THREE.Vector3();
    tierGroup.getWorldPosition(worldPos);
    const worldQuat = new THREE.Quaternion();
    tierGroup.getWorldQuaternion(worldQuat);

    // hide the tier inside the cake; Game/Effects spawn a flying copy
    tierGroup.visible = false;
    if (this.remaining === 0 && this.topper) this.topper.visible = false;
    else if (this.remaining < this.state.length && this.topper) {
      // heart topper stays on the new top tier visually; lift it onto it
      const newTop = [...this.state].reverse().find((s) => s.alive);
      if (newTop) {
        this.topper.position.y = newTop.baseY + (newTop.tier.userData.height ?? 0.5) + 0.18;
      }
    }

    this._lastDropped = { tierGroup, worldPos, worldQuat, index: victim.tier.userData.index };
    this.#applyVisuals();
  }

  /** Consume drop info (called by Game right after update returns dropped). */
  takeDroppedTier() {
    const d = this._lastDropped;
    this._lastDropped = null;
    return d;
  }

  get tiersLeft() { return this.remaining; }
  get tiltMagnitude() { return this.worstTilt; }
}
