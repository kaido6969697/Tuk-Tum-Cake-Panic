/**
 * UI.js — builds all DOM screens/HUD from strings.js and SVG icons.
 *
 * The 3D game owns gameplay; this owns pixels that are not 3D. It exposes:
 *   - updateHUD({timeText, tiersLeft, speedKmh, danger})   called every frame-ish
 *   - showScreen('menu' | 'pause' | 'win' | 'fail' | null)
 *   - showWin({...}) / showFail(...)
 *   - toast(text, {big})   centre pop-up messages ("GO!", "A tier fell off!")
 *   - setMuted(bool)
 * Touch buttons carry data-touch-action attributes; TouchControls binds them.
 * Driving input never enters this file — buttons here only fire callbacks
 * (play / pause / restart / menu) plus the touch-control attributes.
 */
import { STRINGS, formatTime } from '../strings.js';

// --- tiny inline SVG icons (no downloads, crisp at any size) ---
const I = {
  play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 3.8v16.4c0 .8.9 1.3 1.6.9l12-8.2c.6-.4.6-1.4 0-1.8l-12-8.2c-.7-.4-1.6.1-1.6.9z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="4" width="5" height="16" rx="1.5"/><rect x="14" y="4" width="5" height="16" rx="1.5"/></svg>',
  home: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3 2.5 11h2.7v9.2c0 .9.7 1.6 1.6 1.6h4.4v-6.4h5.6v6.4h4.4c.9 0 1.6-.7 1.6-1.6V11h2.7L12 3z"/></svg>',
  restart: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 5.5A6.5 6.5 0 1 1 5.5 12c0-.8.7-1.5 1.5-1.5S8.5 11.2 8.5 12a3.5 3.5 0 1 0 3.5-3.5V11L7 6.2 12 1.4V5.5z" transform="translate(0,1.2)"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 4.5v15c0 .8.9 1.3 1.6.9l9.7-7.5c.5-.4.5-1.4 0-1.8L6.6 3.6c-.7-.4-1.6.1-1.6.9zM17.5 3h2.2c.8 0 1.4.6 1.4 1.4v15.2c0 .8-.6 1.4-1.4 1.4h-2.2z"/></svg>',
  horn: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 10v4h3l5 4.5v-13L6 10H3zm13.9-3.1c1 .9 1.5 2 1.5 3.1s-.5 2.2-1.5 3.1l-1.4-1.5c.5-.4.8-1 .8-1.6s-.3-1.1-.8-1.6l1.4-1.5zM19.6 4c1.7 1.6 2.6 3.7 2.6 6s-.9 4.4-2.6 6l-1.4-1.5c1.3-1.2 2-2.8 2-4.5s-.7-3.3-2-4.5L19.6 4z"/></svg>',
  chevL: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 4 7.5 12 15 20"/></svg>',
  chevR: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4l7.5 8L9 20"/></svg>',
  chevUp2: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9l8-5 8 5"/><path d="M4 17l8-5 8 5"/></svg>',
  chevDown2: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7l8 5 8-5"/><path d="M4 15l8 5 8-5"/></svg>',
  stopwatch: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="13.5" r="7.5"/><path d="M12 6.2V3.4M9.5 3h5M12 13.5l3-2.6"/></svg>',
  crown: '<svg class="crown-icon" viewBox="0 0 24 24" fill="#ffd23e" stroke="#7a3c00" stroke-width="1.2" aria-hidden="true"><path d="M3 17.5 1.8 7 7.4 11 12 4.5 16.6 11 22.2 7 21 17.5H3zm0 2h18v2H3z"/></svg>',
  soundOn: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 9v6h4l5 4.5v-15L7 9H3zm12.5 3c0-1.1-.3-2.1-.9-3l1.4-1.4c1 1.3 1.5 2.8 1.5 4.4s-.5 3.1-1.5 4.4L14.6 15c.6-.9.9-1.9.9-3z"/></svg>',
  soundOff: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 9v6h4l5 4.5v-15L7 9H3zm13.6 3 2.7-2.7-1.4-1.4-2.7 2.7-2.7-2.7-1.4 1.4L13.8 12l-2.7 2.7 1.4 1.4 2.7-2.7 2.7 2.7 1.4-1.4L16.6 12z"/></svg>',
  cake: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="13" width="17" height="7" rx="1.5" fill="#ff7eb0"/><rect x="5.5" y="8.5" width="13" height="5" rx="1.5" fill="#ffb3cd"/><rect x="8" y="4.5" width="8" height="4.5" rx="1.5" fill="#ffd7e8"/><circle cx="12" cy="3.2" r="1.6" fill="#e01e37"/></svg>',
  cowFace: '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="13" rx="7" ry="6" fill="#fff" stroke="#333" stroke-width="1.4"/><ellipse cx="9.5" cy="11" rx="1.6" ry="2.2" fill="#222"/><ellipse cx="8" cy="8.5" rx="2.6" ry="1.3" fill="#f4a7b9" transform="rotate(-25 8 8.5)"/><ellipse cx="16" cy="8.5" rx="2.6" ry="1.3" fill="#f4a7b9" transform="rotate(25 16 8.5)"/><ellipse cx="12" cy="16.5" rx="3.4" ry="2.4" fill="#f7c3d0"/><circle cx="10.4" cy="16.4" r=".8" fill="#8a4b5e"/><circle cx="13.6" cy="16.4" r=".8" fill="#8a4b5e"/></svg>',
  hole: '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="12" rx="9" ry="5.5" fill="#2b2118"/><ellipse cx="12" cy="11" rx="6.5" ry="3.8" fill="#0d0906"/><path d="M4 8l-1.5-2M20 8l1.5-2M12 4.5V2" stroke="#8a6d3b" stroke-width="1.8" stroke-linecap="round"/></svg>',
  bump: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17c3-6 6-8 9-8s6 2 9 8z" fill="#ffd23e" stroke="#333" stroke-width="1.4"/><path d="M8.5 10.6 7 17M15.5 10.6 17 17M12 9v8" stroke="#222" stroke-width="2"/></svg>',
  check: '<svg class="ok-badge" width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.2 14.8-4-4 1.7-1.7 2.3 2.3 4.9-4.9 1.7 1.7-6.6 6.6z"/></svg>',
};

export class UI {
  /**
   * @param {HTMLElement} root #ui-root
   * @param {object} callbacks {onPlay,onResume,onRestart,onMenu,onNextLevel,onPauseToggle,onMuteToggle}
   * @param {boolean} touchMode show touch buttons (touch-capable device)
   */
  constructor(root, callbacks = {}, touchMode = false) {
    this.root = root;
    this.cb = callbacks;
    this.root.classList.toggle('touch-mode', !!touchMode);
    this.muted = false;
    this._toastTimer = 0;
    this._build();
  }

  _build() {
    const S = STRINGS;
    document.title = S.title;
    this.root.innerHTML = `
      <div class="danger-vignette" id="ui-danger"></div>

      <div class="hud" id="ui-hud">
        <div class="pill pill-timer">${I.stopwatch}<span id="ui-time">00:00.00</span></div>
        <div class="pill pill-tiers" id="ui-tiers-pill">${I.cake}
          <div class="tier-stack" id="ui-tier-stack">
            <span class="tier-pip"></span><span class="tier-pip"></span><span class="tier-pip"></span>
          </div>
        </div>
        <div class="hud-buttons">
          <button class="icon-btn" id="ui-mute-btn" aria-label="${S.hud.mute}">${I.soundOn}</button>
          <button class="icon-btn" id="ui-pause-btn" aria-label="${S.hud.pause}">${I.pause}</button>
        </div>
        <div class="pill pill-speed"><span id="ui-speed">0</span><small>${S.hud.speedUnit}</small></div>
      </div>

      <div class="touch-controls" id="ui-touch">
        <div class="touch-cluster cluster-left">
          <button class="touch-btn" data-touch-action="steer-left" aria-label="${S.touch.steerLeft}">${I.chevL}${S.touch.steerLeft}</button>
          <button class="touch-btn" data-touch-action="steer-right" aria-label="${S.touch.steerRight}">${I.chevR}${S.touch.steerRight}</button>
        </div>
        <button class="touch-btn horn-btn" data-touch-action="horn" aria-label="${S.touch.horn}">${I.horn}${S.touch.horn}</button>
        <div class="touch-cluster cluster-right">
          <button class="touch-btn brake-btn" data-touch-action="brake" aria-label="${S.touch.brake}">${I.chevDown2}${S.touch.brake}</button>
          <button class="touch-btn gas-btn" data-touch-action="gas" aria-label="${S.touch.gas}">${I.chevUp2}${S.touch.gas}</button>
        </div>
      </div>

      <div class="toast" id="ui-toast"></div>

      <section class="screen screen-dim" id="screen-menu">
        ${I.crown}
        <h1 class="game-title">
          <span class="t-top">${S.menu.titleTop}</span>
          <span class="t-bottom">${S.menu.titleBottom}</span>
        </h1>
        <p class="tagline">${S.menu.tagline}</p>
        <div class="menu-buttons">
          <button class="btn btn-primary" id="btn-play">${I.play}${S.menu.play}</button>
          <button class="btn btn-dark" id="btn-sound">${I.soundOn}<span id="sound-label">${S.menu.soundOn}</span></button>
        </div>
        <div class="how-card">
          <h2>${S.menu.howToTitle}</h2>
          <p>🎂 ${S.menu.goal}<br>${S.menu.goalDetail}</p>
          <p class="keys">⌨️ ${S.menu.controlsKeyboard}</p>
          <p class="keys">👆 ${S.menu.controlsTouch}</p>
          <div class="chips">
            <span class="chip">${I.cake}${S.menu.tiersInfo.split('.')[0]}!</span>
            <span class="chip">${I.cowFace}${S.signs.cow}</span>
            <span class="chip">${I.hole}${S.signs.pothole}</span>
            <span class="chip">${I.bump}${S.signs.bump}</span>
          </div>
        </div>
      </section>

      <section class="screen screen-scrim" id="screen-pause">
        <h1 class="big-result win">${S.pause.title}</h1>
        <div class="result-buttons">
          <button class="btn btn-primary" id="btn-resume">${I.play}${S.pause.resume}</button>
          <button class="btn" id="btn-pause-restart">${I.restart}${S.pause.restart}</button>
          <button class="btn" id="btn-pause-menu">${I.home}${S.pause.menu}</button>
        </div>
      </section>

      <section class="screen screen-dim" id="screen-win">
        ${I.crown}
        <h1 class="big-result win">${S.win.title}</h1>
        <div class="result-card">
          <span>${I.check}${S.win.message}</span>
          <span class="stars" id="win-stars"></span>
          <span>${S.win.timeLabel}: <span id="win-time">00:00.00</span> · ${S.win.tiersLabel}: <span id="win-tiers">3</span></span>
        </div>
        <div class="level-label" id="win-level"></div>
        <div class="result-buttons">
          <button class="btn btn-primary" id="btn-next">${I.next}${S.win.nextLevel}</button>
          <button class="btn" id="btn-win-restart">${I.restart}${S.win.playAgain}</button>
          <button class="btn" id="btn-win-menu">${I.home}${S.win.menu}</button>
        </div>
      </section>

      <section class="screen screen-scrim" id="screen-fail">
        <h1 class="big-result fail">${S.fail.title}</h1>
        <div class="result-card"><span>💥 ${S.fail.message}</span></div>
        <div class="result-buttons">
          <button class="btn btn-primary" id="btn-retry">${I.restart}${S.fail.retry}</button>
          <button class="btn" id="btn-fail-menu">${I.home}${S.fail.menu}</button>
        </div>
      </section>
    `;

    this.el = {};
    this.root.querySelectorAll('[id]').forEach((n) => { this.el[n.id] = n; });

    const on = (id, fn) => this.el[id]?.addEventListener('click', (e) => { e.preventDefault(); fn?.(); });
    on('btn-play', () => this.cb.onPlay?.());
    on('btn-resume', () => this.cb.onResume?.());
    on('btn-pause-restart', () => this.cb.onRestart?.());
    on('btn-pause-menu', () => this.cb.onMenu?.());
    on('btn-next', () => this.cb.onNextLevel?.());
    on('btn-win-restart', () => this.cb.onRestart?.());
    on('btn-win-menu', () => this.cb.onMenu?.());
    on('btn-retry', () => this.cb.onRestart?.());
    on('btn-fail-menu', () => this.cb.onMenu?.());
    on('ui-pause-btn', () => this.cb.onPauseToggle?.());
    const toggleMute = () => this.cb.onMuteToggle?.();
    on('ui-mute-btn', toggleMute);
    on('btn-sound', toggleMute);
  }

  /** state: 'menu' | 'playing' | 'paused' | 'win' | 'fail' */
  setState(state) {
    this.el['screen-menu']?.classList.toggle('visible', state === 'menu');
    this.el['screen-pause']?.classList.toggle('visible', state === 'paused');
    this.el['screen-win']?.classList.toggle('visible', state === 'win');
    this.el['screen-fail']?.classList.toggle('visible', state === 'fail');
    this.el['ui-hud']?.classList.toggle('visible', state !== 'menu');
    this.el['ui-touch']?.classList.toggle('playing', state === 'playing');
    if (state !== 'playing') this.setDanger(0);
  }

  updateHUD({ time, tiersLeft, speedKmh, danger = 0 }) {
    if (this.el['ui-time']) {
      const txt = typeof time === 'number' ? formatTime(time) : time;
      if (this.el['ui-time'].textContent !== txt) this.el['ui-time'].textContent = txt;
    }
    if (this.el['ui-speed']) {
      const kmh = String(Math.round(Math.abs(speedKmh || 0)));
      if (this.el['ui-speed'].textContent !== kmh) this.el['ui-speed'].textContent = kmh;
    }
    if (this.el['ui-tier-stack']) {
      const pips = this.el['ui-tier-stack'].children;
      for (let i = 0; i < pips.length; i++) {
        // pips are in DOM order bottom->top visually reversed? We mark from the top:
        // index 2 (top) is lost first.
        const lost = i >= tiersLeft;
        pips[i].classList.toggle('lost', lost);
      }
      this.el['ui-tiers-pill']?.classList.toggle('danger', danger > 0.62);
    }
    this.setDanger(danger);
  }

  setDanger(danger01) {
    const el = this.el['ui-danger'];
    if (!el) return;
    const v = Math.max(0, Math.min(1, (danger01 - 0.45) / 0.55));
    el.style.opacity = v > 0 ? String(0.25 + v * 0.75) : '0';
  }

  showWin({ time, tiersLeft, stars, level }) {
    if (this.el['win-time']) this.el['win-time'].textContent = formatTime(time);
    if (this.el['win-tiers']) this.el['win-tiers'].textContent = `${tiersLeft} / 3`;
    if (this.el['win-stars']) {
      this.el['win-stars'].innerHTML = [1, 2, 3]
        .map((n) => `<span class="${n <= stars ? 'star-on' : ''}">★</span>`).join('');
    }
    if (this.el['win-level']) this.el['win-level'].textContent = level ? `Level ${level}` : '';
    this.setState('win');
  }

  showFail() {
    this.setState('fail');
  }

  toast(text, { big = false } = {}) {
    const el = this.el['ui-toast'];
    if (!el) return;
    el.textContent = text;
    el.classList.remove('show', 'big');
    void el.offsetWidth; // restart CSS animation
    el.classList.add('show');
    if (big) el.classList.add('big');
  }

  setMuted(muted) {
    this.muted = muted;
    const icon = muted ? I.soundOff : I.soundOn;
    if (this.el['ui-mute-btn']) this.el['ui-mute-btn'].innerHTML = icon;
    if (this.el['btn-sound']) {
      this.el['btn-sound'].innerHTML = `${icon}<span id="sound-label">${muted ? STRINGS.menu.soundOff : STRINGS.menu.soundOn}</span>`;
      this.el['sound-label'] = this.el['btn-sound'].querySelector('#sound-label');
    }
  }
}
