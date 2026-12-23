/**
 * KeyboardControls — writes the 'keyboard' source into the shared InputState.
 *
 *   W / ↑        gas
 *   S / ↓        brake / reverse
 *   A D / ← →    steer left / right
 *   Space        horn
 *   R            restart        (callback, not driving input)
 *   Esc / P      pause toggle   (callback, not driving input)
 *
 * This module knows nothing about gameplay; it only fills InputState.
 */
import { InputState } from './InputState.js';

export class KeyboardControls {
  /**
   * @param {InputState} input shared input state
   * @param {{onRestart?: Function, onPauseToggle?: Function}} callbacks
   */
  constructor(input, callbacks = {}) {
    this.input = input;
    this.sourceId = input.registerSource('keyboard');
    this.callbacks = callbacks;
    this.keys = new Set();
    this._onKeyDown = (e) => this.#handle(e, true);
    this._onKeyUp = (e) => this.#handle(e, false);
    this._onBlur = () => {
      this.keys.clear();
      this.#flush();
    };
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  /** Re-write current key state (e.g. after a pause cleared the input). */
  resync() {
    this.#flush();
  }

  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    this.input.clearSource(this.sourceId);
  }

  #handle(e, down) {
    const code = e.code;
    const isDrivingKey = [
      'KeyW', 'KeyA', 'KeyS', 'KeyD',
      'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
    ].includes(code);
    if (isDrivingKey) e.preventDefault(); // no page scroll / button re-trigger

    if (down && !e.repeat) {
      if (code === 'KeyR') this.callbacks.onRestart?.();
      if (code === 'Escape' || code === 'KeyP') this.callbacks.onPauseToggle?.();
    }

    if (down) this.keys.add(code);
    else this.keys.delete(code);
    this.#flush();
  }

  #flush() {
    const k = this.keys;
    const gas = k.has('KeyW') || k.has('ArrowUp') ? 1 : 0;
    const brake = k.has('KeyS') || k.has('ArrowDown') ? 1 : 0;
    const left = k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0;
    const right = k.has('KeyD') || k.has('ArrowRight') ? 1 : 0;
    this.input.setSource(this.sourceId, {
      gas,
      brake,
      steer: right - left,
      horn: k.has('Space'),
    });
  }
}
