// The screenshot scenes behind ?shot=start|play|tide|end. Each one plays the
// real rules forward from a fresh world for a fixed time, steered by an
// autopilot (close in on the nearest creature, aim with a two-step lead, fire,
// dash out of trouble, burst when the Lantern is full and the field is crowded,
// chase pearls when it is safe, keep clear of what is closing in), so the
// frame is what a real game looks like and the same seed always gives the same
// frame. No scene is drawn by hand. The effects advance with the world, so a
// particle or floating score never outlives its moment in the frozen frame.
import { FIELD, DIVER, LANTERN, STEP } from './tuning.js';
import { EV_OVER } from './abyss.js';
import { BOSS_ENTER } from './boss.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './paint.js';

const START_SECONDS = 5;
const PLAY_LIMIT_SECONDS = 45;
const TIDE_TARGET_WAVE = 4;
const LIMIT_SECONDS = 600;

/** How far the diver lets a shot travel before it stops firing at that range. */
const FIRE_RANGE = 560;

/**
 * The autopilot. It closes in when its target is far, strafes slowly while it
 * shoots at mid range (a still diver hits; a sprinting one does not), and runs
 * when something gets too close — dashing if the threat is very close. Pearls
 * are chased only when nothing is near. The Lantern Burst goes off when the
 * meter is full and the field is crowded.
 */
function autopilot(state, skill) {
  const p = state.diver;
  let target = null;
  let targetD = Infinity;
  for (const e of state.creatures) {
    if (!e.active) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < targetD) {
      targetD = d;
      target = e;
    }
  }
  // The Lanternfish is the priority target while it is up: it is worth
  // 500 points and it is the thing trying to run the diver down.
  if (state.boss && state.boss.active) {
    const bd = Math.hypot(state.boss.x - p.x, state.boss.y - p.y);
    if (bd < targetD) {
      targetD = bd;
      target = state.boss;
    }
  }
  let pearl = null;
  let pearlD = Infinity;
  for (const s of state.pearls) {
    if (!s.active) continue;
    const d = Math.hypot(s.x - p.x, s.y - p.y);
    if (d < pearlD) {
      pearlD = d;
      pearl = s;
    }
  }
  let nearCount = 0;
  for (const e of state.creatures) {
    if (!e.active) continue;
    if (Math.hypot(e.x - p.x, e.y - p.y) < 300) nearCount += 1;
  }

  let mx = 0;
  let my = 0;
  if (target && targetD < 170) {
    // Run from the threat, full speed — but never into a corner: near an
    // edge, pull back toward the middle so the fight stays in the open.
    const dx = p.x - target.x;
    const dy = p.y - target.y;
    const len = Math.hypot(dx, dy) || 1;
    mx = dx / len;
    my = dy / len;
    if (p.x < 180) mx += 0.7;
    if (p.x > FIELD.width - 180) mx -= 0.7;
    if (p.y < 140) my += 0.7;
    if (p.y > FIELD.height - 140) my -= 0.7;
    const mlen = Math.hypot(mx, my) || 1;
    mx /= mlen;
    my /= mlen;
  } else if (target && targetD > 480) {
    // Close in, full speed, with a pull toward the middle so the fight
    // stays in the open instead of chasing one creature into a corner.
    const dx = target.x - p.x;
    const dy = target.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    const cx = FIELD.width / 2 - p.x;
    const cy = FIELD.height / 2 - p.y;
    const clen = Math.hypot(cx, cy) || 1;
    mx = (dx / len) * 0.75 + (cx / clen) * 0.25;
    my = (dy / len) * 0.75 + (cy / clen) * 0.25;
    const mlen = Math.hypot(mx, my) || 1;
    mx /= mlen;
    my /= mlen;
  } else if (target) {
    // Strafe slowly around the target while shooting.
    const dx = target.x - p.x;
    const dy = target.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    mx = (-dy / len) * 0.3;
    my = (dx / len) * 0.3;
  } else if (pearl && pearlD < 320) {
    const dx = pearl.x - p.x;
    const dy = pearl.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    mx = dx / len;
    my = dy / len;
  } else {
    const dx = FIELD.width / 2 - p.x;
    const dy = FIELD.height / 2 - p.y;
    const len = Math.hypot(dx, dy) || 1;
    if (len > 60) {
      mx = (dx / len) * 0.5;
      my = (dy / len) * 0.5;
    }
  }

  // Aim at the nearest creature with a two-step lead; fire only inside range.
  let aimX = p.x;
  let aimY = p.y - 120;
  let firing = false;
  if (target && targetD < FIRE_RANGE) {
    let flight = targetD / DIVER.harpoonSpeed;
    const px = target.x + target.vx * flight;
    const py = target.y + target.vy * flight;
    flight = Math.hypot(px - p.x, py - p.y) / DIVER.harpoonSpeed;
    aimX = target.x + target.vx * flight;
    aimY = target.y + target.vy * flight;
    firing = skill > 0;
  }
  // Dash away when something is right on top of the diver.
  const dash = target !== null && targetD < 120 && p.dashCooldown <= 0;
  // Burst when the Lantern is full and the field is crowded.
  const burst = p.lantern >= LANTERN.max && nearCount >= 3;
  return { mx, my, aimX, aimY, firing, dash, burst };
}

/**
 * A hurried diver for the end scene: it drifts, never dodges, and fires wide
 * of everything — it lands the odd lucky hit, so the run lasts into the
 * second wave, and then the creatures catch it, the way a first-time player
 * goes down.
 */
function doomedDiver(state, stepIndex) {
  const p = state.diver;
  const a = stepIndex * 0.021;
  // Aim at the nearest creature, but a fixed distance wide of it.
  let aimX = p.x;
  let aimY = p.y - 120;
  let target = null;
  let targetD = Infinity;
  for (const e of state.creatures) {
    if (!e.active) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < targetD) {
      targetD = d;
      target = e;
    }
  }
  if (target) {
    aimX = target.x + 90;
    aimY = target.y + 90;
  }
  return {
    mx: Math.sin(a) * 0.35,
    my: Math.cos(a * 0.7) * 0.35,
    aimX,
    aimY,
    firing: true,
    dash: false,
    burst: false,
  };
}

function liveCreatures(state) {
  let n = 0;
  for (const e of state.creatures) if (e.active) n += 1;
  return n;
}

/**
 * Is this a frame worth showing? The diver near the middle of the field with
 * at least two creatures close by: the fight in the open, not one creature
 * chased into a corner while the rest of the field sits empty.
 */
function goodFrame(state) {
  const p = state.diver;
  if (p.x < 300 || p.x > FIELD.width - 300 || p.y < 180 || p.y > FIELD.height - 180) return false;
  let near = 0;
  for (const e of state.creatures) {
    if (!e.active) continue;
    if (Math.hypot(e.x - p.x, e.y - p.y) < 420) near += 1;
  }
  return near >= 2;
}

/**
 * Set `world` to the named scene (start, play, tide or end; any other name is
 * start) and return the screen to draw over it and the best score to show.
 * `fx` is the effects pool the world calls into: it advances one step per
 * world step, so the staged frame shows only live effects.
 */
export function stageShot(name, world, fx) {
  function advance(dt, input) {
    const events = world.step(dt, { mx: input.mx, my: input.my, aimX: input.aimX, aimY: input.aimY, firing: input.firing }, { dash: input.dash, burst: input.burst }, false);
    if (fx && fx.step) fx.step(dt);
    return events;
  }

  world.reset();
  if (name !== 'play' && name !== 'tide' && name !== 'end' && name !== 'boss') {
    for (let i = 0; i < START_SECONDS / STEP; i += 1) {
      advance(STEP, autopilot(world.state, 1));
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'end') {
    for (let i = 0; i < LIMIT_SECONDS / STEP; i += 1) {
      if (advance(STEP, doomedDiver(world.state, i)) & EV_OVER) {
        return { screen: SCREEN_OVER, best: world.state.score };
      }
    }
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'boss') {
    // The boss fight, framed: wave 5 reached, the Lanternfish in the open
    // with the diver, its health bar up. If the diver somehow clears wave 5
    // first, take the opening of the next wave instead of an empty field.
    let bossSeen = -1;
    for (let i = 0; i < LIMIT_SECONDS / STEP; i += 1) {
      const events = advance(STEP, autopilot(world.state, 1));
      if (events & EV_OVER) return { screen: SCREEN_OVER, best: world.state.score };
      if (world.state.boss.active) {
        if (bossSeen < 0) bossSeen = i;
        const bd = Math.hypot(world.state.boss.x - world.state.diver.x, world.state.boss.y - world.state.diver.y);
        // The fight is short — the autopilot can kill the boss in seconds —
        // so take the first settled frame once it has arrived and is
        // circling: diver mid-field, boss close by. Waiting for a crowded
        // frame like the other scenes missed the fight entirely.
        const p = world.state.diver;
        const midField = p.x > 300 && p.x < FIELD.width - 300 && p.y > 180 && p.y < FIELD.height - 180;
        if (midField && bd < 480 && world.state.boss.phase !== BOSS_ENTER && i - bossSeen > 60) break;
        if (i - bossSeen > 1800) break;
      }
      if (world.state.wave > 5 && liveCreatures(world.state) >= 2) break;
    }
    const over = world.state.lives === 0;
    return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'tide') {
    let wave4Start = -1;
    for (let i = 0; i < LIMIT_SECONDS / STEP; i += 1) {
      const events = advance(STEP, autopilot(world.state, 1));
      if (events & EV_OVER) return { screen: SCREEN_OVER, best: world.state.score };
      // A busy Riptide frame: wave 4 reached, the ring still closing in —
      // break once the field is crowded, or a few seconds into the wave so
      // the frame shows the Riptide at full strength rather than an empty field.
      if (world.state.wave >= TIDE_TARGET_WAVE) {
        if (wave4Start < 0) wave4Start = i;
        if ((liveCreatures(world.state) >= 5 && goodFrame(world.state)) || i - wave4Start > 1200) break;
      }
      // A fast diver can clear the Riptide outright: then take the opening of
      // the next wave, once its creatures have arrived, rather than an empty field.
      if (world.state.wave > TIDE_TARGET_WAVE && liveCreatures(world.state) >= 2) break;
    }
    const over = world.state.lives === 0;
    return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
  }
  // Mid-wave, not mid-lull: freeze once wave 3 is under way with the field
  // busy and the fight in the open, so the frame shows the fight rather than
  // the breather after it or one creature chased into a corner.
  for (let i = 0; i < PLAY_LIMIT_SECONDS / STEP; i += 1) {
    if (advance(STEP, autopilot(world.state, 1)) & EV_OVER) break;
    if (world.state.wave >= 3 && liveCreatures(world.state) >= 4 && goodFrame(world.state)) break;
  }
  const over = world.state.lives === 0;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
}
