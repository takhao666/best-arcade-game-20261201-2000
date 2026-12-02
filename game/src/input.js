// Keyboard and mouse input. WASD or arrows steer, the mouse aims, holding the
// mouse button or Space fires. Shift or the right mouse button dashes; Q or E
// fires the Lantern Burst. One-shot presses (start, restart, pause, dash,
// burst) are queued as bit flags and taken once by the loop, so a press between
// two frames is never lost and never counted twice. The aim point is reported
// in the playfield's own coordinates, so the world never learns the window size.

import { FIELD } from './tuning.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_DASH = 8;
export const ACTION_BURST = 16;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const RESTART = new Set(['KeyR']);
const DASH = new Set(['ShiftLeft', 'ShiftRight']);
const BURST = new Set(['KeyQ', 'KeyE']);

export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  let mouseDown = false;
  let rightDown = false;
  let aimX = FIELD.width / 2;
  let aimY = FIELD.height / 2 - 120;

  function updateAim(event) {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / FIELD.width, rect.height / FIELD.height);
    const ox = (rect.width - FIELD.width * scale) / 2;
    const oy = (rect.height - FIELD.height * scale) / 2;
    aimX = (event.clientX - rect.left - ox) / scale;
    aimY = (event.clientY - rect.top - oy) / scale;
  }

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code) || DOWN.has(event.code) || LEFT.has(event.code) || RIGHT.has(event.code)) {
      keys.add(event.code);
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else if (DASH.has(event.code)) {
      if (!event.repeat) actions |= ACTION_DASH;
    } else if (BURST.has(event.code)) {
      if (!event.repeat) actions |= ACTION_BURST;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
  });
  // A key released while the tab is hidden never sends keyup: let go on blur.
  window.addEventListener('blur', () => {
    keys.clear();
    mouseDown = false;
    rightDown = false;
  });
  canvas.addEventListener('pointermove', updateAim);
  canvas.addEventListener('pointerdown', (event) => {
    updateAim(event);
    if (event.button === 2) {
      rightDown = true;
      actions |= ACTION_DASH;
    } else {
      mouseDown = true;
      actions |= ACTION_CONFIRM;
    }
  });
  window.addEventListener('pointerup', (event) => {
    if (event.button === 2) rightDown = false;
    else mouseDown = false;
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    /** Move vector, each component -1, 0 or 1, normalised on the diagonal. */
    move() {
      let mx = 0;
      let my = 0;
      for (const code of keys) {
        if (UP.has(code)) my -= 1;
        else if (DOWN.has(code)) my += 1;
        else if (LEFT.has(code)) mx -= 1;
        else if (RIGHT.has(code)) mx += 1;
      }
      if (mx !== 0 && my !== 0) {
        mx *= Math.SQRT1_2;
        my *= Math.SQRT1_2;
      }
      return { mx, my };
    },
    /** True while the fire button or Space is held. */
    firing() {
      return mouseDown || keys.has('Space');
    },
    /** The aim point in playfield coordinates. */
    aim() {
      return { x: aimX, y: aimY };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
