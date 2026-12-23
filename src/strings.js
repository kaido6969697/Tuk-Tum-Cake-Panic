/**
 * strings.js — EVERY piece of player-visible text lives here.
 *
 * No UI code should hard-code English. Add a key here first, then use it.
 * Short, simple English only (the game is meant to be readable at a glance,
 * on a phone, while driving badly).
 */
export const STRINGS = {
  // Document / loading
  title: 'Tuk Tuk Cake Panic',
  loading: 'Loading…',

  // Start screen
  menu: {
    titleTop: 'Tuk Tuk',
    titleBottom: 'Cake Panic',
    tagline: 'Drive Fast… Deliver the Cake!',
    play: 'Play',
    howToTitle: 'How to play',
    goal: 'Deliver the wedding cake to the WEDDING gate!',
    goalDetail: 'Drive gently. Wild driving shakes the cake loose.',
    tiersInfo: '3 cake tiers. Lose all 3 and it is game over!',
    cowInfo: 'Beep at the cow to hurry it along!',
    controlsKeyboard: 'W / ↑ drive · S / ↓ brake & reverse · A D / ← → steer · Space horn · R restart',
    controlsTouch: 'On-screen buttons work with many fingers at once.',
    soundOn: 'Sound: ON',
    soundOff: 'Sound: OFF',
  },

  // HUD
  hud: {
    tiersLabel: 'Cake',
    speedUnit: 'km/h',
    pause: 'Pause',
    mute: 'Sound',
    go: 'GO!',
    warning: 'CAKE DANGER!',
    tierLost: 'A tier fell off!',
    cowScared: 'Beep! The cow hurries!',
    cowHit: 'MOO! Watch the cake!',
    bumpHint: 'Slow down!',
    potholeHint: 'Pothole!',
    offRoadHint: 'Bumpy grass!',
  },

  // Pause screen
  pause: {
    title: 'Paused',
    resume: 'Resume',
    restart: 'Restart',
    menu: 'Main Menu',
  },

  // Win screen
  win: {
    title: 'YOU WIN!',
    message: 'Cake Delivered Successfully!',
    timeLabel: 'Time',
    tiersLabel: 'Tiers left',
    nextLevel: 'Next Level',
    playAgain: 'Play Again',
    menu: 'Main Menu',
  },

  // Fail screen
  fail: {
    title: 'GAME OVER',
    message: 'You lost all the cake tiers!',
    retry: 'Retry',
    menu: 'Main Menu',
  },

  // Touch buttons (labels under the icons)
  touch: {
    steerLeft: 'Steer',
    steerRight: 'Steer',
    brake: 'BRAKE',
    gas: 'GAS',
    horn: 'HORN',
  },

  // Obstacle warning signs (canvas textures drawn in-world)
  signs: {
    wedding: 'WEDDING',
    cow: 'COW!',
    pothole: 'POTHOLE!',
    bump: 'SLOW!',
    plate: 'Just Deliver!',
  },
};

/** Format seconds as mm:ss.cc (e.g. 45.72 -> "00:45.72"). */
export function formatTime(seconds) {
  const totalCs = Math.round(Math.max(0, seconds) * 100);
  const m = Math.floor(totalCs / 6000);
  const s = Math.floor((totalCs % 6000) / 100);
  const cs = totalCs % 100;
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(m)}:${pad(s)}.${pad(cs)}`;
}
