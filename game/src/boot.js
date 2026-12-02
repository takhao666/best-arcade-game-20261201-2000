// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), the effects advance
// with it, and the painter paints what is there. The game moves between four
// screens: title, play, paused and game over.
//
// ?seed=N fixes the spawn pattern. ?shot=start|play|tide|end (with &seed=N)
// stages that scene instead of running the loop, paints it and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, LIVES, STEP } from './tuning.js';
import { createSeededRandom } from './rng.js';
import { createAbyss, EV_HIT, EV_KILL, EV_OVER, EV_WAVE } from './abyss.js';
import { ACTION_BURST, ACTION_CONFIRM, ACTION_DASH, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createGlow } from './glow.js';
import { createPainter, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './paint.js';
import { stageShot } from './stage.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const fx = createGlow();
const world = createAbyss(createSeededRandom(seed), fx);
const painter = createPainter(canvas, fx);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world, fx);
  // The scene is fully simulated already, so paint at once (a headless
  // screenshot may fire before the first animation frame) and again on the
  // next frames; the fixed time keeps snow and spins the same every run.
  painter.draw(world.state, scene.screen, scene.best, 4.2);
  let painted = 0;
  function paint() {
    painter.draw(world.state, scene.screen, scene.best, 4.2);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
  window.__shotReady = true;
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce(`Diving. ${LIVES} divers. Wave 1.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(`Game over. Score ${world.state.score}. Best ${best}.`);
  }

  function handleActions(actions) {
    if (actions & ACTION_RESTART && (screen === SCREEN_OVER || screen === SCREEN_PLAY)) {
      startGame();
      return;
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step(oneShot) {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { mx: 0, my: 0, aimX: world.state.diver.x, aimY: world.state.diver.y - 120, firing: false }, { dash: false, burst: false }, true);
      return;
    }
    const move = input.move();
    const aim = input.aim();
    const events = world.step(STEP, { mx: move.mx, my: move.my, aimX: aim.x, aimY: aim.y, firing: input.firing() }, oneShot, false);
    if (events & EV_OVER) endGame();
    else if (events & EV_HIT) announce(world.state.lives === 1 ? 'Hit. 1 diver left.' : `Hit. ${world.state.lives} divers left.`);
    else if (events & EV_WAVE) announce(`Wave ${world.state.wave} clear.`);
    else if (events & EV_KILL && world.state.combo >= 4) announce(`Combo x${world.state.combo}.`);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    // Take the frame's one-shot presses once: the screen handler gets them,
    // and dash/burst ride into the first world step only, never a replayed one.
    const raw = input.takeActions();
    handleActions(raw);
    let oneShot = { dash: Boolean(raw & ACTION_DASH), burst: Boolean(raw & ACTION_BURST) };
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(oneShot);
        oneShot = { dash: false, burst: false };
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    fx.step(STEP);
    painter.draw(world.state, screen, best, now / 1000);
  }

  // Leaving the tab pauses a running game rather than letting creatures close in unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Abyssal Drift. Press Space or click to dive.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
