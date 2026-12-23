/**
 * TouchControls — writes the 'touch' source into the shared InputState.
 *
 * Multi-touch is the whole point: steer (bottom-left), brake + gas
 * (bottom-right) and horn must all be holdable at the same time, e.g.
 * gas in your right thumb, steering with your left, mid-corner, while
 * beeping at the cow.
 *
 * Implementation: Pointer Events. Each button tracks the set of active
 * pointerIds holding it down, so two fingers on "gas" plus one on "left"
 * plus a thumb on "horn" all register independently, and a finger sliding
 * off a button releases only that button. `touch-action: none` in CSS
 * stops the browser from scrolling/zooming instead.
 */
import { InputState } from './InputState.js';

export class TouchControls {
  /**
   * @param {InputState} input shared input state
   * @param {HTMLElement} root element containing [data-touch-action] buttons
   */
  constructor(input, root) {
    this.input = input;
    this.sourceId = input.registerSource('touch');
    this.root = root;
    /** action -> Set<pointerId> */
    this.active = new Map();
    this._bindings = [];

    const buttons = root.querySelectorAll('[data-touch-action]');
    buttons.forEach((btn) => {
      const action = btn.dataset.touchAction;
      if (!this.active.has(action)) this.active.set(action, new Set());
      const held = this.active.get(action);

      const bind = (type, handler) => {
        btn.addEventListener(type, handler);
        this._bindings.push({ btn, type, handler });
      };
      const down = (e) => {
        e.preventDefault();
        try { btn.setPointerCapture?.(e.pointerId); } catch { /* synthetic/edge pointers */ }
        held.add(e.pointerId);
        btn.classList.add('is-down');
        this.#flush();
      };
      const up = (e) => {
        held.delete(e.pointerId);
        if (held.size === 0) btn.classList.remove('is-down');
        this.#flush();
      };
      bind('pointerdown', down);
      bind('pointerup', up);
      bind('pointercancel', up);
      bind('lostpointercapture', up);
      bind('contextmenu', (e) => e.preventDefault());
    });
  }

  destroy() {
    this._bindings.forEach(({ btn, type, handler }) => btn.removeEventListener(type, handler));
    this._bindings = [];
    this.active.clear();
    this.input.clearSource(this.sourceId);
  }

  releaseAll() {
    for (const set of this.active.values()) set.clear();
    this.root.querySelectorAll('[data-touch-action].is-down').forEach((b) => b.classList.remove('is-down'));
    this.#flush();
  }

  #flush() {
    const held = (action) => (this.active.get(action)?.size ?? 0) > 0;
    const left = held('steer-left') ? 1 : 0;
    const right = held('steer-right') ? 1 : 0;
    this.input.setSource(this.sourceId, {
      steer: right - left,
      gas: held('gas') ? 1 : 0,
      brake: held('brake') ? 1 : 0,
      horn: held('horn'),
    });
  }

  /** True on devices that should show the touch buttons at all. */
  static isTouchDevice() {
    const coarse = window.matchMedia?.('(pointer: coarse)').matches;
    const noHover = window.matchMedia?.('(hover: none)').matches;
    return coarse || noHover || 'ontouchstart' in window;
  }
}
