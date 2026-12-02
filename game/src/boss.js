// The Lanternfish — ABYSSAL DRIFT's boss. One shows up on every 5th wave:
// a huge anglerfish that drops in from the dark, circles the diver while
// calling Plankton minions to its side, flashes a warning, then charges
// straight at the lamp. Hurt it below half health and it goes frantic:
// faster circles, faster charges, minions twice as often.
//
// The boss owns no drawing and no browser: update() moves it and reports
// what it did through the hooks the world passes in (spawnMinion,
// burst, floater, shake), and the world owns collisions, scoring and pearls.
// A boss is a plain object so the world can keep it beside the creature pool
// without growing that pool.
import { BOSS, FIELD } from './tuning.js';

export const BOSS_ENTER = 'enter';
export const BOSS_ORBIT = 'orbit';
export const BOSS_TELEGRAPH = 'telegraph';
export const BOSS_CHARGE = 'charge';
export const BOSS_RECOVER = 'recover';

/** A fresh, inactive boss. The world wakes it with summonBoss(). */
export function createBoss() {
  return {
    active: false,
    phase: BOSS_ENTER,
    x: FIELD.width / 2,
    y: -80,
    vx: 0,
    vy: 0,
    hp: BOSS.hp,
    maxHp: BOSS.hp,
    radius: BOSS.radius,
    // Phase clock: counts down in the current phase, then the boss moves on.
    clock: 0,
    // Where the boss sits on its orbit around the diver, in radians.
    orbitAngle: 0,
    // The charge's locked-in direction, set when the telegraph ends.
    chargeX: 0,
    chargeY: 0,
    minionClock: 0,
    minionsOut: 0,
    // Flashes white for a beat whenever a harpoon lands, so hits read.
    hitFlash: 0,
    // How many times this boss has charged; the orbit gets tighter each lap.
    charges: 0,
  };
}

/** True once the boss has lost half its health: everything gets faster. */
export function bossEnraged(boss) {
  return boss.hp > 0 && boss.hp * 2 <= boss.maxHp;
}

/** Wake the boss for wave `waveNumber`: it drops in from above the field,
 * tougher on later boss waves, and announces itself with a banner. */
export function summonBoss(boss, waveNumber, random) {
  boss.active = true;
  boss.phase = BOSS_ENTER;
  boss.x = FIELD.width / 2 + (random() - 0.5) * 320;
  boss.y = -BOSS.radius - 10;
  boss.vx = 0;
  boss.vy = 0;
  boss.maxHp = BOSS.hp + BOSS.hpPerBossWave * (Math.floor(waveNumber / BOSS.everyWave) - 1);
  boss.hp = boss.maxHp;
  boss.clock = BOSS.enterSeconds;
  boss.orbitAngle = random() * Math.PI * 2;
  boss.chargeX = 0;
  boss.chargeY = 0;
  boss.minionClock = BOSS.minionFirst;
  boss.minionsOut = 0;
  boss.hitFlash = 0;
  boss.charges = 0;
}

/** One harpoon's worth of damage. Returns 'dead' when the boss goes down. */
export function damageBoss(boss, amount) {
  if (!boss.active) return 'gone';
  boss.hp -= amount;
  boss.hitFlash = 0.12;
  return boss.hp <= 0 ? 'dead' : 'hurt';
}

function steerToward(boss, tx, ty, accel, dt, cap) {
  const dx = tx - boss.x;
  const dy = ty - boss.y;
  const len = Math.hypot(dx, dy) || 1;
  boss.vx += (dx / len) * accel * dt;
  boss.vy += (dy / len) * accel * dt;
  const speed = Math.hypot(boss.vx, boss.vy);
  if (speed > cap) {
    boss.vx = (boss.vx / speed) * cap;
    boss.vy = (boss.vy / speed) * cap;
  }
}

function dragBoss(boss, dt, amount) {
  const keep = Math.exp(-amount * dt);
  boss.vx *= keep;
  boss.vy *= keep;
}

function callMinions(boss, hooks) {
  if (!hooks || typeof hooks.spawnMinion !== 'function') return;
  // Cap by what is still swimming, not by what has ever been called: the
  // old cumulative count meant the boss went quiet after six minions for
  // the whole fight, however many the diver cleared.
  const alive = typeof hooks.liveMinions === 'function' ? hooks.liveMinions() : boss.minionsOut;
  const slots = Math.min(2, BOSS.maxMinions - alive);
  for (let i = 0; i < slots; i += 1) {
    const side = i === 0 ? -1 : 1;
    hooks.spawnMinion(
      boss.x + side * (boss.radius + 18),
      boss.y + (i % 2 === 0 ? -14 : 14),
    );
    boss.minionsOut += 1;
  }
  if (slots > 0 && hooks.floater) {
    hooks.floater(boss.x, boss.y - boss.radius - 12, 'MINIONS!', '#ffd166');
  }
}

/**
 * Advance the boss one fixed step. `diver` is the world's diver object;
 * `hooks` carries the world-side effects the boss may trigger. Returns a
 * string describing the notable thing that happened this step, or ''.
 */
export function updateBoss(boss, dt, diver, hooks) {
  if (!boss.active) return '';
  if (boss.hitFlash > 0) boss.hitFlash = Math.max(0, boss.hitFlash - dt);
  const frantic = bossEnraged(boss);
  const orbitSpeed = frantic ? BOSS.orbitSpeed * 1.6 : BOSS.orbitSpeed;
  const chargeSpeed = frantic ? BOSS.chargeSpeed * 1.25 : BOSS.chargeSpeed;
  boss.clock -= dt;

  if (boss.phase === BOSS_ENTER) {
    // Sink from the dark to a point above the diver, then start circling.
    steerToward(boss, diver.x, diver.y - BOSS.orbitRadius, 900, dt, 240);
    if (boss.clock <= 0) {
      boss.phase = BOSS_ORBIT;
      boss.clock = BOSS.orbitSeconds;
      boss.orbitAngle = Math.atan2(boss.y - diver.y, boss.x - diver.x);
      return 'arrived';
    }
  } else if (boss.phase === BOSS_ORBIT) {
    // Circle the diver, tightening a little with every charge survived.
    const tighten = Math.max(150, BOSS.orbitRadius - boss.charges * 22);
    boss.orbitAngle += orbitSpeed * dt;
    const tx = diver.x + Math.cos(boss.orbitAngle) * tighten;
    const ty = diver.y + Math.sin(boss.orbitAngle) * tighten;
    steerToward(boss, tx, ty, 1500, dt, 300);
    boss.minionClock -= dt;
    if (boss.minionClock <= 0) {
      boss.minionClock = frantic ? BOSS.minionEveryEnraged : BOSS.minionEvery;
      callMinions(boss, hooks);
      return 'minions';
    }
    if (boss.clock <= 0) {
      boss.phase = BOSS_TELEGRAPH;
      boss.clock = BOSS.telegraphSeconds;
      if (hooks && hooks.shake) hooks.shake(4);
      return 'telegraph';
    }
  } else if (boss.phase === BOSS_TELEGRAPH) {
    // Hold almost still and flash: the charge is coming, get out of the way.
    dragBoss(boss, dt, 6);
    if (boss.clock <= 0) {
      const dx = diver.x - boss.x;
      const dy = diver.y - boss.y;
      const len = Math.hypot(dx, dy) || 1;
      boss.chargeX = dx / len;
      boss.chargeY = dy / len;
      boss.phase = BOSS_CHARGE;
      boss.clock = BOSS.chargeSeconds;
      boss.vx = boss.chargeX * chargeSpeed;
      boss.vy = boss.chargeY * chargeSpeed;
      return 'charge';
    }
  } else if (boss.phase === BOSS_CHARGE) {
    // Locked in: no steering, just the rush. A wall ends the charge early.
    if (boss.clock <= 0
      || boss.x < boss.radius || boss.x > FIELD.width - boss.radius
      || boss.y < boss.radius || boss.y > FIELD.height - boss.radius) {
      boss.phase = BOSS_RECOVER;
      boss.clock = BOSS.recoverSeconds;
      boss.charges += 1;
      if (hooks && hooks.shake) hooks.shake(8);
      return 'recover';
    }
  } else {
    // Catching its breath, drifting slow, before it circles again.
    dragBoss(boss, dt, 3);
    if (boss.clock <= 0) {
      boss.phase = BOSS_ORBIT;
      boss.clock = BOSS.orbitSeconds * (frantic ? 0.7 : 1);
      boss.orbitAngle = Math.atan2(boss.y - diver.y, boss.x - diver.x);
      return 'orbit';
    }
  }

  boss.x += boss.vx * dt;
  boss.y += boss.vy * dt;
  boss.x = Math.max(boss.radius, Math.min(FIELD.width - boss.radius, boss.x));
  // While it is still dropping in, the boss may sit above the field's edge;
  // once it has arrived it stays inside like everything else.
  const top = boss.phase === BOSS_ENTER ? -boss.radius - 10 : boss.radius;
  boss.y = Math.max(top, Math.min(FIELD.height - boss.radius, boss.y));
  return '';
}
