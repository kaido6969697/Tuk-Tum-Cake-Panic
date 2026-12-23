/**
 * Game.js — orchestrates everything: renderer, scene, level, vehicle,
 * cake, input sources, UI, sound, camera and the state machine
 * (menu → playing → paused / win / fail).
 *
 * Gameplay code reads driving input ONLY through the shared InputState
 * (keyboard + touch today; network players later). It never sees a DOM
 * event or a key code.
 */
import * as THREE from 'three';
import { STRINGS } from '../strings.js';
import { InputState } from '../input/InputState.js';
import { KeyboardControls } from '../input/KeyboardControls.js';
import { TouchControls } from '../input/TouchControls.js';
import { UI } from '../ui/UI.js';
import { SoundFX } from '../audio/SoundFX.js';
import { Level, LEVEL } from '../world/Level.js';
import { createTukTuk, createCake } from '../world/models.js';
import { VehicleController } from './VehicleController.js';
import { CakeWobble } from './CakeWobble.js';
import { Effects } from './Effects.js';

const MAX_SPEED = 12.5; // must match VehicleController.MAX_FORWARD (engine sound + FOV kick)

export class Game {
  constructor(gameRoot, uiRoot) {
    this.gameRoot = gameRoot;
    this.uiRoot = uiRoot;
    this.mode = 'menu';
    this.level = 1;
    this.timer = 0;
    this.elapsed = 0;
    this.shakeAmp = 0;
    this.cowHitCooldown = 0;
    this.hornFxCooldown = 0;
    this.creakCooldown = 0;
    this.exhaustAcc = 0;
    this.dustAcc = 0;
    this.pendingFail = 0;
    this.hudDanger = 0;
    this.muted = false;
    this._perfTime = 0;
    this._perfFrames = 0;
    this._pixelStep = 0;

    this.#setupRenderer();
    this.#setupScene();
    this.#setupLightsAndSky();

    // world + actors
    this.levelObj = new Level(this.scene);
    this.tuk = createTukTuk();
    this.scene.add(this.tuk);
    this.cake = createCake();
    this.tuk.userData.cakeMount.add(this.cake);
    this.cakeWobble = new CakeWobble(this.cake);
    this.effects = new Effects(this.scene);

    // input: one shared state, separate writer modules
    this.input = new InputState();
    this.ui = new UI(this.uiRoot, {
      onPlay: () => this.startGame(1),
      onResume: () => { this.sound.unlock(); this.sound.click(); this.resume(); },
      onRestart: () => this.startGame(this.level),
      onNextLevel: () => this.startGame(this.level + 1),
      onMenu: () => { this.sound.unlock(); this.sound.click(); this.toMenu(); },
      onPauseToggle: () => this.togglePause(),
      onMuteToggle: () => this.toggleMute(),
    }, TouchControls.isTouchDevice());
    this.keyboard = new KeyboardControls(this.input, {
      onRestart: () => {
        if (this.mode === 'playing' || this.mode === 'paused' || this.mode === 'win' || this.mode === 'fail') {
          this.startGame(this.level);
        }
      },
      onPauseToggle: () => this.togglePause(),
    });
    this.touch = new TouchControls(this.input, this.ui.root);
    this.sound = new SoundFX();

    this.vehicle = new VehicleController(this.tuk, this.input, {
      onBumpHit: (s) => this.#onBumpHit(s),
      onPotholeHit: (s) => this.#onPotholeHit(s),
      onFenceHit: (s) => this.#onFenceHit(s),
    });

    this.cameraPos = new THREE.Vector3(0, 5, 18);
    this.cameraLook = new THREE.Vector3(0, 2, 0);
    this._tmpV = new THREE.Vector3();
    this._tmpV2 = new THREE.Vector3();

    this.#bindWindowEvents();
    this.toMenu();

    this._raf = requestAnimationFrame(this._loop);
  }

  /* ---------------------------------------------------------- setup ---- */
  #setupRenderer() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.pixelSteps = [Math.min(window.devicePixelRatio || 1, 1.75), 1.4, 1.2, 1];
    this.renderer.setPixelRatio(this.pixelSteps[0]);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.gameRoot.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 1200);
  }

  #setupScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x63b8ff);
    this.scene.fog = new THREE.Fog(0xa8dcff, 95, 300);
  }

  #setupLightsAndSky() {
    const hemi = new THREE.HemisphereLight(0xcfe9ff, 0x6abe6a, 1.0);
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight(0xfff1d6, 1.9);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.camera.left = -38;
    this.sun.shadow.camera.right = 38;
    this.sun.shadow.camera.top = 38;
    this.sun.shadow.camera.bottom = -38;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 160;
    this.sun.shadow.bias = -0.0006;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    // painted sky dome that follows the camera (cheap gradient, no assets)
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 4; skyCanvas.height = 256;
    const g = skyCanvas.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#2f9df6');
    grad.addColorStop(0.45, '#63b8ff');
    grad.addColorStop(0.75, '#a8dcff');
    grad.addColorStop(1, '#dff4ff');
    g.fillStyle = grad;
    g.fillRect(0, 0, 4, 256);
    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    this.skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(500, 16, 10),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false })
    );
    this.skyDome.renderOrder = -10;
    this.scene.add(this.skyDome);
  }

  #bindWindowEvents() {
    this._onResize = () => {
      const w = window.innerWidth, h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };
    window.addEventListener('resize', this._onResize);
    this._onVis = () => {
      if (document.hidden && this.mode === 'playing') this.pause();
    };
    document.addEventListener('visibilitychange', this._onVis);
  }

  destroy() {
    cancelAnimationFrame(this._raf);
    window.removeEventListener('resize', this._onResize);
    document.removeEventListener('visibilitychange', this._onVis);
    this.keyboard.destroy();
    this.touch.destroy();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  /* ------------------------------------------------------- state flow -- */
  startGame(level) {
    this.sound.unlock();
    this.sound.click();
    // drop button focus so Space (horn) can't re-trigger the Play button
    if (document.activeElement?.blur) document.activeElement.blur();
    this.level = Math.max(1, level | 0);
    this.timer = 0;
    this.pendingFail = 0;
    this.cowHitCooldown = 0;
    this.shakeAmp = 0;
    this.effects.clearRun();
    this.cakeWobble.reset();
    this.vehicle.reset();
    this.levelObj.resetCow(this.level - 1);
    this.mode = 'playing';
    this.ui.setState('playing');
    this.ui.updateHUD({ time: 0, tiersLeft: this.cakeWobble.tiersLeft, speedKmh: 0, danger: 0 });
    this.ui.toast(STRINGS.hud.go, { big: true });
    this.touch.releaseAll();
    this.#snapCamera();
    // a little confetti at the start line for ceremony
    this._tmpV.copy(this.vehicle.pos); this._tmpV.y = 3;
    this.effects.confettiBurst(this._tmpV, 70, 5);
  }

  toMenu() {
    this.mode = 'menu';
    this.level = 1;
    this.levelObj.resetCow(0);
    this.effects.clearRun();
    this.cakeWobble.reset();
    this.vehicle.reset();
    this.input.clearAll();
    this.touch?.releaseAll();
    this.ui.setState('menu');
    // park the camera for the menu orbit
    this.cameraPos.set(7.5, 3.4, LEVEL.startZ + 7);
    this.cameraLook.set(0, 1.8, LEVEL.startZ);
  }

  pause() {
    if (this.mode !== 'playing') return;
    this.mode = 'paused';
    this.ui.setState('paused');
    this.input.clearAll();
    this.touch.releaseAll();
  }

  resume() {
    if (this.mode !== 'paused') return;
    this.mode = 'playing';
    this.ui.setState('playing');
    this.keyboard.resync(); // pick up keys still being held through the pause
  }

  togglePause() {
    if (this.mode === 'playing') this.pause();
    else if (this.mode === 'paused') { this.sound.unlock(); this.resume(); }
  }

  toggleMute() {
    this.sound.unlock();
    this.muted = !this.muted;
    this.sound.setMuted(this.muted);
    this.ui.setMuted(this.muted);
    if (!this.muted) this.sound.click();
  }

  #winGame() {
    const tiers = this.cakeWobble.tiersLeft;
    const t = this.timer;
    let stars = 1;
    if (tiers === 3) stars = t <= 75 ? 3 : 2;
    else if (tiers === 2) stars = t <= 85 ? 2 : 1;
    this.mode = 'win';
    this.pendingFail = 0;
    this.sound.winJingle();
    this.ui.showWin({ time: t, tiersLeft: tiers, stars, level: this.level });
    this.input.clearAll();
    this.touch.releaseAll();
    // confetti cannons at the gate!
    this.effects.confettiBurst(new THREE.Vector3(-5, 5.5, LEVEL.finishZ), 110, 8);
    this.effects.confettiBurst(new THREE.Vector3(5, 5.5, LEVEL.finishZ), 110, 8);
    this.effects.confettiBurst(new THREE.Vector3(this.vehicle.pos.x, 4.2, this.vehicle.pos.z), 90, 6);
  }

  #failGame() {
    this.mode = 'fail';
    this.ui.showFail();
    this.input.clearAll();
    this.touch.releaseAll();
  }

  /* ------------------------------------------------------- collisions -- */
  #onBumpHit(strength) {
    if (this.mode !== 'playing') return;
    this.cakeWobble.impulse(-(0.9 + strength * 3.6), (Math.random() - 0.5) * strength * 1.8);
    this.sound.thud(0.3 + strength * 0.6);
    this.shakeAmp = Math.min(1, this.shakeAmp + 0.2 + strength * 0.45);
    const p = this.vehicle.pos.clone(); p.y = 0.4;
    this.effects.dustBurst(p, 8, 0xd9c9a8);
    if (strength > 0.5) this.ui.toast(STRINGS.hud.bumpHint);
  }

  #onPotholeHit(strength) {
    if (this.mode !== 'playing') return;
    this.cakeWobble.impulse(1.2 + strength * 3.2, (Math.random() - 0.5) * strength * 3.4);
    this.sound.thud(0.5 + strength * 0.6);
    this.shakeAmp = Math.min(1, this.shakeAmp + 0.3 + strength * 0.5);
    const p = this.vehicle.pos.clone(); p.y = 0.35;
    this.effects.dustBurst(p, 12, 0xb8a888);
    this.ui.toast(STRINGS.hud.potholeHint);
  }

  #onFenceHit(strength) {
    if (this.mode !== 'playing') return;
    const side = this.vehicle.pos.x > 0 ? -1 : 1; // cake flops back toward the road
    this.cakeWobble.impulse(0.4, side * (1 + strength * 2.2));
    this.sound.thud(0.4 + strength * 0.5);
    this.shakeAmp = Math.min(1, this.shakeAmp + 0.35);
  }

  #checkCowCollision() {
    if (this.mode !== 'playing' || this.cowHitCooldown > 0) return;
    const cow = this.levelObj.cowPosition;
    const dx = this.vehicle.pos.x - cow.x;
    const dz = this.vehicle.pos.z - cow.z;
    const e = (dx / 2.1) ** 2 + (dz / 1.6) ** 2;
    if (e < 1 && Math.abs(this.vehicle.speed) > 0.6) {
      this.cowHitCooldown = 1.6;
      const away = this.vehicle.cowBump(cow);
      this.cakeWobble.impulse(-1.4, away.x * 3.0 + (Math.random() - 0.5) * 1.5);
      this.levelObj.scareCow();
      this.sound.moo();
      this.sound.thud(0.8);
      this.shakeAmp = Math.min(1, this.shakeAmp + 0.7);
      const p = this.vehicle.pos.clone(); p.y = 0.8;
      this.effects.dustBurst(p, 12, 0xd9c9a8);
      this.ui.toast(STRINGS.hud.cowHit);
    }
  }

  #handleHorn() {
    if (this.mode !== 'playing') return;
    if (this.input.horn) {
      this.sound.horn();
      if (this.hornFxCooldown <= 0) {
        this.hornFxCooldown = 0.3;
        const fwd = this.vehicle.forward;
        const p = this.vehicle.pos.clone().addScaledVector(fwd, 1.6);
        p.y = this.vehicle.pos.y + 1.3;
        this.effects.hornRing(p, fwd);
      }
    }
    if (this.input.hornPressedEdge) {
      const cow = this.levelObj.cowPosition;
      const toCow = this._tmpV.subVectors(cow, this.vehicle.pos);
      const fwd = this.vehicle.forward;
      const ahead = toCow.dot(fwd);
      const sideDist = Math.abs(toCow.x * fwd.z - toCow.z * fwd.x);
      if (ahead > -3 && Math.hypot(toCow.x, toCow.z) < 26 && sideDist < 9) {
        this.levelObj.scareCow();
        this.sound.moo();
        this.ui.toast(STRINGS.hud.cowScared);
      }
    }
  }

  #handleTierDrop() {
    const info = this.cakeWobble.takeDroppedTier();
    if (!info) return;
    const veh = this.vehicle;
    const fwd = veh.forward;
    const vel = fwd.clone().multiplyScalar(veh.speed * 0.65);
    vel.y = 2.6;
    // fling sideways, away from the lean direction
    const side = new THREE.Vector3(fwd.z, 0, -fwd.x);
    vel.addScaledVector(side, (Math.random() > 0.5 ? 1 : -1) * (1 + Math.random()));
    this.effects.spawnDroppedTier(info.tierGroup, info, vel);
    this.sound.splat();
    this.shakeAmp = Math.min(1, this.shakeAmp + 0.55);
    this.ui.toast(STRINGS.hud.tierLost);
    if (this.cakeWobble.tiersLeft <= 0) {
      // let the last tier tumble in view before the fail screen
      this.pendingFail = 1.25;
      this.input.clearAll();
      this.touch.releaseAll();
    }
  }

  /* ------------------------------------------------------------ loop --- */
  _loop = (now) => {
    this._raf = requestAnimationFrame(this._loop);
    const dt = Math.min(0.05, this.#nowSeconds(now));
    this.elapsed += dt;

    if (this.mode === 'paused') {
      this.sound.updateEngine(0, 0, false);
      this.renderer.render(this.scene, this.camera);
      this.input.endFrame();
      return;
    }

    this.#update(dt);
    this.#updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
    this.input.endFrame();
    this.#perfAdapt(dt);
  };

  #lastNow = 0;
  #nowSeconds(nowMs) {
    if (!nowMs) { this.#lastNow = performance.now(); return 0.016; }
    const d = (nowMs - this.#lastNow) / 1000;
    this.#lastNow = nowMs;
    return d > 0 ? d : 0.016;
  }

  #update(dt) {
    const playing = this.mode === 'playing';
    const coasting = this.mode === 'win' || this.mode === 'fail';

    this.levelObj.update(dt, this.elapsed, this.vehicle.pos.z);
    this.cowHitCooldown = Math.max(0, this.cowHitCooldown - dt);
    this.hornFxCooldown = Math.max(0, this.hornFxCooldown - dt);
    this.creakCooldown = Math.max(0, this.creakCooldown - dt);
    this.shakeAmp *= Math.exp(-3.2 * dt);

    if (playing) {
      this.timer += dt;
      // fixed-ish substeps so fast driving can't tunnel through the cow/bump
      const steps = Math.max(1, Math.min(4, Math.ceil(dt / 0.0167)));
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        this.vehicle.update(h);
        this.#checkCowCollision();
      }
      this.#handleHorn();

      // cake physics from vehicle motion signals
      const rumble = this.vehicle.offRoad * Math.min(Math.abs(this.vehicle.speed) / 8, 1);
      const { dropped, danger } = this.cakeWobble.update(dt, {
        longAccel: this.vehicle.longAccel,
        latAccel: this.vehicle.latAccel,
        offRoadRumble: rumble,
      }, this.elapsed);
      this.hudDanger = danger;
      if (dropped) this.#handleTierDrop();
      if (danger > 0.62 && this.creakCooldown <= 0) {
        this.creakCooldown = 0.45 + Math.random() * 0.4;
        this.sound.creak();
      }

      // win / pending fail
      if (this.pendingFail > 0) {
        this.pendingFail -= dt;
        if (this.pendingFail <= 0) this.#failGame();
      } else if (this.vehicle.pos.z <= LEVEL.finishZ + 0.5 && this.cakeWobble.tiersLeft > 0) {
        this.#winGame();
      }
    } else if (coasting) {
      // roll to a stop (input already cleared), keep the cake wobbling
      this.vehicle.update(dt);
      this.cakeWobble.update(dt, {
        longAccel: this.vehicle.longAccel,
        latAccel: this.vehicle.latAccel,
        offRoadRumble: 0,
      }, this.elapsed);
    } else if (this.mode === 'menu') {
      // gentle idle settle so the cake looks alive on the menu
      this.cakeWobble.update(Math.min(dt, 0.03), { longAccel: 0, latAccel: 0, offRoadRumble: 0 }, this.elapsed);
    }

    // exhaust + dust
    this.#updateExhaust(dt);

    // effects always animate except when paused (handled in _loop)
    this.effects.update(dt);

    // HUD + engine sound
    if (this.mode !== 'menu') {
      this.ui.updateHUD({
        time: this.timer,
        tiersLeft: this.cakeWobble.tiersLeft,
        speedKmh: this.vehicle.speedKmh,
        danger: this.mode === 'playing' ? this.hudDanger : 0,
      });
    }
    this.sound.updateEngine(
      Math.abs(this.vehicle.speed) / MAX_SPEED,
      this.input.gas,
      this.mode === 'playing'
    );
  }

  #updateExhaust(dt) {
    if (this.mode === 'menu' || this.mode === 'paused') return;
    const veh = this.vehicle;
    const speedAbs = Math.abs(veh.speed);
    const tip = this._tmpV;
    this.tuk.userData.exhaustTip.getWorldPosition(tip);
    const fwd = veh.forward;

    this.exhaustAcc += dt * (1.5 + this.input.gas * 7 + speedAbs * 0.5);
    while (this.exhaustAcc >= 1) {
      this.exhaustAcc -= 1;
      const vel = fwd.clone().multiplyScalar(-1.2);
      vel.y = 0.7 + Math.random() * 0.4;
      vel.x += (Math.random() - 0.5) * 0.3;
      vel.z += (Math.random() - 0.5) * 0.3;
      this.effects.spawnPuff(tip, {
        color: this.input.gas > 0.5 ? 0xb9c0c7 : 0xdfe5ea,
        size: 0.1 + Math.random() * 0.06, grow: 0.35, life: 0.55 + Math.random() * 0.25,
        vel, opacity: 0.32,
      });
    }
    // dust kicked up on the grass verge
    if (veh.offRoad > 0.35 && speedAbs > 4) {
      this.dustAcc += dt * speedAbs * 0.8;
      while (this.dustAcc >= 1) {
        this.dustAcc -= 1;
        const p = veh.pos.clone().addScaledVector(fwd, -1.2);
        p.y = 0.25;
        this.effects.spawnPuff(p, {
          color: 0xcbb593, size: 0.16, grow: 0.5, life: 0.6,
          vel: new THREE.Vector3((Math.random() - 0.5) * 1.5, 0.8, (Math.random() - 0.5) * 1.5), opacity: 0.5,
        });
      }
    }
  }

  /* ---------------------------------------------------------- camera --- */
  #desiredCameraPos(out) {
    const veh = this.vehicle;
    const fwd = veh.forward;
    const aspect = this.camera.aspect || 1.6;
    const portrait = aspect < 1;
    const dist = portrait ? 14.5 : 10.8;
    const height = portrait ? 6.6 : 5.1;
    out.copy(veh.pos).addScaledVector(fwd, -dist);
    out.y = veh.pos.y + height;
    return out;
  }

  #snapCamera() {
    this.#desiredCameraPos(this.cameraPos);
    this.camera.position.copy(this.cameraPos);
    this.cameraLook.copy(this.vehicle.pos);
    this.cameraLook.y += 2.1;
    this.camera.lookAt(this.cameraLook);
  }

  #updateCamera(dt) {
    const veh = this.vehicle;
    if (this.mode === 'menu') {
      // slow showcase orbit around the parked tuk-tuk + cake
      const t = this.elapsed * 0.22;
      const r = 8.2;
      this._tmpV.set(
        veh.pos.x + Math.sin(t) * r,
        veh.pos.y + 3.2 + Math.sin(this.elapsed * 0.5) * 0.5,
        veh.pos.z + Math.cos(t) * r
      );
      const k = 1 - Math.exp(-2.4 * dt);
      this.cameraPos.lerp(this._tmpV, k);
      this.cameraLook.lerp(this._tmpV2.set(veh.pos.x, veh.pos.y + 2.0, veh.pos.z), k);
    } else {
      const k = 1 - Math.exp(-5.2 * dt);
      this.#desiredCameraPos(this._tmpV);
      this.cameraPos.lerp(this._tmpV, k);
      // look slightly ahead of the tuk so the cake (on the roof) stays framed
      const fwd = veh.forward;
      this._tmpV2.copy(veh.pos).addScaledVector(fwd, 3.2);
      this._tmpV2.y = veh.pos.y + 2.15;
      this.cameraLook.lerp(this._tmpV2, 1 - Math.exp(-7 * dt));
    }

    this.camera.position.copy(this.cameraPos);
    if (this.shakeAmp > 0.003) {
      const s = this.shakeAmp * 0.22;
      this.camera.position.x += Math.sin(this.elapsed * 71) * s;
      this.camera.position.y += Math.cos(this.elapsed * 83) * s * 0.7;
      this.camera.position.z += Math.sin(this.elapsed * 59) * s * 0.5;
    }
    this.camera.lookAt(this.cameraLook);

    // sky dome + sun follow along
    this.skyDome.position.copy(this.camera.position);
    this.sun.position.set(veh.pos.x + 34, veh.pos.y + 55, veh.pos.z + 28);
    this.sun.target.position.copy(veh.pos);
    this.sun.target.updateMatrixWorld();

    // gentle speed FOV kick
    const portrait = (this.camera.aspect || 1.6) < 1;
    const baseFov = portrait ? 70 : 62;
    const targetFov = baseFov + Math.min(Math.abs(veh.speed) / MAX_SPEED, 1) * 6;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 3);
      this.camera.updateProjectionMatrix();
    }
  }

  /* ------------------------------------------------- adaptive quality -- */
  #perfAdapt(dt) {
    if (this.mode !== 'playing') return;
    this._perfTime += dt;
    this._perfFrames++;
    if (this._perfTime >= 2.5) {
      const fps = this._perfFrames / this._perfTime;
      this._perfTime = 0;
      this._perfFrames = 0;
      if (fps < 42 && this._pixelStep < this.pixelSteps.length - 1) {
        this._pixelStep++;
        this.renderer.setPixelRatio(this.pixelSteps[this._pixelStep]);
      }
    }
  }
}
