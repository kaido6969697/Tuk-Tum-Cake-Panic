/**
 * InputState — the ONE shared input state for the tuk-tuk.
 *
 * Steering, gas, brake and horn are each separate modules
 * (KeyboardControls, TouchControls, and later *_Player adapters for the
 * 1–4 player mode where friends each hold one control). Every module only
 * ever WRITES its own entry here; game logic only ever READS the merged
 * values below. Nothing in gameplay code touches a DOM event or a key.
 *
 * Merge rules (designed for the future party mode):
 *   steer : sum of all sources, clamped to [-1, 1]   (two players fighting
 *           over the wheel cancel each other out — funny and fair)
 *   gas   : max of all sources, 0..1                 (anyone flooring it, it goes)
 *   brake : max of all sources, 0..1
 *   horn  : any source pressing horn counts as pressed
 *
 * A source is just a string id ('keyboard', 'touch', 'player1-steer', …)
 * plus a partial { steer?, gas?, brake?, horn? }.
 */
export class InputState {
  constructor() {
    this.sources = new Map(); // id -> {steer, gas, brake, horn}
    this._prevGas = 0;
    this._prevHorn = false;
    this.gasPressedEdge = false; // true for exactly one frame when horn/gas goes down
    this.hornPressedEdge = false;
  }

  registerSource(id) {
    if (!this.sources.has(id)) {
      this.sources.set(id, { steer: 0, gas: 0, brake: 0, horn: false });
    }
    return id;
  }

  /** Write this source's current control values. Missing keys keep old values. */
  setSource(id, partial) {
    this.registerSource(id);
    const s = this.sources.get(id);
    if (partial.steer !== undefined) s.steer = clamp(partial.steer, -1, 1);
    if (partial.gas !== undefined) s.gas = clamp(partial.gas, 0, 1);
    if (partial.brake !== undefined) s.brake = clamp(partial.brake, 0, 1);
    if (partial.horn !== undefined) s.horn = !!partial.horn;
  }

  clearSource(id) {
    if (this.sources.has(id)) this.sources.set(id, { steer: 0, gas: 0, brake: 0, horn: false });
  }

  clearAll() {
    for (const id of this.sources.keys()) this.clearSource(id);
  }

  /** Merged steering: -1 (full left) .. +1 (full right). */
  get steer() {
    let v = 0;
    for (const s of this.sources.values()) v += s.steer;
    return clamp(v, -1, 1);
  }

  /** Merged gas: 0..1 */
  get gas() {
    let v = 0;
    for (const s of this.sources.values()) v = Math.max(v, s.gas);
    return v;
  }

  /** Merged brake: 0..1 */
  get brake() {
    let v = 0;
    for (const s of this.sources.values()) v = Math.max(v, s.brake);
    return v;
  }

  /** Merged horn: true while any source holds the horn. */
  get horn() {
    for (const s of this.sources.values()) if (s.horn) return true;
    return false;
  }

  /**
   * Call once per frame AFTER gameplay reads the values, so that
   * `hornPressedEdge` / `gasPressedEdge` are true for exactly one frame
   * (used for the "beep!" cow scare and UI sounds).
   */
  endFrame() {
    const h = this.horn;
    const g = this.gas;
    this.hornPressedEdge = h && !this._prevHorn;
    this.gasPressedEdge = g > 0.05 && this._prevGas <= 0.05;
    this._prevHorn = h;
    this._prevGas = g;
  }
}

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}
