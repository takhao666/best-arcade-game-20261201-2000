// The game's rules and state, with no drawing and no browser in it: the
// lantern-diver's submersible, its harpoons, five kinds of deep-sea creature,
// the pearls they drop, the waves that escalate, the combo that pays for risk,
// the Lantern meter that charges on kills and grazes, and the power-ups.
// step() advances one fixed step and returns what happened as bit flags, so
// the caller can react without the world knowing about screens or sound.
// Pools are allocated once, at boot; nothing here allocates per frame.
import {
  BOSS, COMBO, DIVER, ENEMY, FIELD, HARPOON, INK, LANTERN, LIVES, MAGNET, POOL, POWERUP, WAVE,
} from './tuning.js';
import {
  BOSS_ENTER, createBoss, damageBoss, summonBoss, updateBoss,
} from './boss.js';

export const EV_HIT = 1;
export const EV_KILL = 2;
export const EV_PEARL = 4;
export const EV_OVER = 8;
export const EV_WAVE = 16;
export const EV_POWERUP = 32;
export const EV_BURST = 64;
export const EV_GRAZE = 128;

export const KIND_PLANKTON = 'plankton';
export const KIND_NEEDLE = 'needle';
export const KIND_SQUID = 'squid';
export const KIND_JELLY = 'jelly';
export const KIND_GULPER = 'gulper';
export const KIND_LANTERNFISH = 'lanternfish';

function dist2(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function createAbyss(random, fx) {
  const diver = {
    x: FIELD.width / 2, y: FIELD.height / 2, vx: 0, vy: 0,
    angle: -Math.PI / 2, fireTimer: 0, invulnerable: 0,
    shield: false, tripleTimer: 0, rapidTimer: 0, magnetTimer: 0,
    dashTimer: 0, dashCooldown: 0, dashX: 0, dashY: 0,
    lantern: 0,
  };
  const harpoons = [];
  for (let i = 0; i < POOL.harpoons; i += 1) harpoons.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0 });
  const creatures = [];
  for (let i = 0; i < POOL.enemies; i += 1) {
    creatures.push({ active: false, kind: KIND_PLANKTON, x: 0, y: 0, vx: 0, vy: 0, hp: 1, radius: 14, t: 0, state: 0, fireTimer: 0, dashX: 0, dashY: 0, phase: 0, minion: false });
  }
  const pearls = [];
  for (let i = 0; i < POOL.pearls; i += 1) pearls.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0 });
  const ink = [];
  for (let i = 0; i < POOL.ink; i += 1) ink.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, grazed: false });
  const powerups = [];
  for (let i = 0; i < POOL.powerups; i += 1) powerups.push({ active: false, kind: 'triple', x: 0, y: 0, vx: 0, vy: 0, life: 0 });

  const state = {
    diver, harpoons, creatures, pearls, ink, powerups,
    boss: createBoss(),
    score: 0, best: 0, lives: LIVES, wave: 1, elapsed: 0,
    combo: 1, comboTimer: 0, kills: 0, pearlsGot: 0, grazes: 0, bursts: 0, bossesDown: 0,
    waveState: 'fight', breather: 0, spawnTimer: 0, spawnQueue: [],
    riptide: false, bossWave: false, currentAngle: 0, deathCause: '', over: false,
    banner: '', bannerTimer: 0,
  };

  function free(pool) {
    for (let i = 0; i < pool.length; i += 1) if (!pool[i].active) return pool[i];
    return null;
  }

  function reset() {
    diver.x = FIELD.width / 2;
    diver.y = FIELD.height / 2;
    diver.vx = 0;
    diver.vy = 0;
    diver.angle = -Math.PI / 2;
    diver.fireTimer = 0;
    diver.invulnerable = 0;
    diver.shield = false;
    diver.tripleTimer = 0;
    diver.rapidTimer = 0;
    diver.magnetTimer = 0;
    diver.dashTimer = 0;
    diver.dashCooldown = 0;
    diver.lantern = 0;
    state.boss.active = false;
    state.boss.phase = BOSS_ENTER;
    state.boss.hp = BOSS.hp;
    state.boss.maxHp = BOSS.hp;
    for (const pool of [harpoons, creatures, pearls, ink, powerups]) {
      for (const item of pool) item.active = false;
    }
    state.score = 0;
    state.lives = LIVES;
    state.wave = 1;
    state.elapsed = 0;
    state.combo = 1;
    state.comboTimer = 0;
    state.kills = 0;
    state.pearlsGot = 0;
    state.grazes = 0;
    state.bursts = 0;
    state.bossesDown = 0;
    state.bossWave = false;
    state.deathCause = '';
    state.over = false;
    startWave(1);
  }

  /** Build the spawn queue for a wave: the mix unlocks new kinds as waves rise. */
  function startWave(n) {
    state.wave = n;
    state.riptide = n % WAVE.riptideEvery === 0;
    state.bossWave = n % BOSS.everyWave === 0;
    if (state.riptide) state.currentAngle = random() * Math.PI * 2;
    // A boss wave is about the boss: half the usual small fry, and the
    // Lanternfish itself drops in from the dark as the wave opens.
    const budget = state.bossWave
      ? Math.max(4, Math.floor((WAVE.baseBudget + WAVE.budgetPerWave * (n - 1)) / 2))
      : WAVE.baseBudget + WAVE.budgetPerWave * (n - 1);
    if (state.bossWave) summonBoss(state.boss, n, random);
    const queue = [];
    const kinds = [KIND_PLANKTON];
    if (n >= 2) kinds.push(KIND_NEEDLE);
    if (n >= 3) kinds.push(KIND_SQUID);
    if (n >= 4) kinds.push(KIND_JELLY);
    if (n >= 5) kinds.push(KIND_GULPER);
    for (let i = 0; i < budget; i += 1) {
      let kind = kinds[Math.floor(random() * kinds.length)];
      // Jellies stay rare; a Riptide is a ring of fast small fry.
      if (kind === KIND_JELLY && random() < 0.6) kind = KIND_PLANKTON;
      if (state.riptide && random() < 0.7) kind = random() < 0.55 ? KIND_PLANKTON : KIND_GULPER;
      queue.push(kind);
    }
    // Shuffle so the wave never arrives in one kind's block.
    for (let i = queue.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      const tmp = queue[i];
      queue[i] = queue[j];
      queue[j] = tmp;
    }
    state.spawnQueue = queue;
    state.spawnTimer = 0.4;
    state.waveState = 'fight';
    // A big centre-screen announcement, so the wave change is unmissable.
    state.banner = state.bossWave
      ? `LANTERNFISH — WAVE ${n}`
      : state.riptide ? `RIPTIDE — WAVE ${n}` : `WAVE ${n}`;
    state.bannerTimer = 2.0;
  }

  function edgePoint() {
    const side = Math.floor(random() * 4);
    if (side === 0) return { x: random() * FIELD.width, y: -30 };
    if (side === 1) return { x: random() * FIELD.width, y: FIELD.height + 30 };
    if (side === 2) return { x: -30, y: random() * FIELD.height };
    return { x: FIELD.width + 30, y: random() * FIELD.height };
  }

  function spawnCreature(kind) {
    const e = free(creatures);
    if (!e) return;
    const def = ENEMY[kind];
    let p;
    if (state.riptide) {
      // The ring closes in around the midpoint between the diver and the
      // field's centre: a threat, but the fight stays in the open, not pinned
      // to a wall the diver happened to be hugging.
      const cx = (diver.x + FIELD.width / 2) / 2;
      const cy = (diver.y + FIELD.height / 2) / 2;
      const a = random() * Math.PI * 2;
      p = { x: cx + Math.cos(a) * 420, y: cy + Math.sin(a) * 420 };
      p.x = Math.max(20, Math.min(FIELD.width - 20, p.x));
      p.y = Math.max(20, Math.min(FIELD.height - 20, p.y));
    } else {
      p = edgePoint();
    }
    e.active = true;
    e.kind = kind;
    e.x = p.x;
    e.y = p.y;
    e.vx = 0;
    e.vy = 0;
    e.hp = def.hp;
    e.radius = def.radius;
    e.t = 0;
    e.state = 0;
    e.fireTimer = 1.5 + random() * 1.5;
    e.dashX = 0;
    e.dashY = 0;
    e.phase = random() * Math.PI * 2;
    e.minion = false;
  }

  function dropPearls(x, y, n) {
    for (let i = 0; i < n; i += 1) {
      const s = free(pearls);
      if (!s) return;
      const a = random() * Math.PI * 2;
      s.active = true;
      s.x = x;
      s.y = y;
      s.vx = Math.cos(a) * (40 + random() * 90);
      s.vy = Math.sin(a) * (40 + random() * 90);
      s.life = COMBO.pearlLife;
    }
  }

  function dropPowerup(x, y) {
    const p = free(powerups);
    if (!p) return;
    const kinds = ['triple', 'shield', 'rapid', 'magnet'];
    p.active = true;
    p.kind = kinds[Math.floor(random() * kinds.length)];
    p.x = x;
    p.y = y;
    p.vx = (random() - 0.5) * 40;
    p.vy = 30;
    p.life = 9;
  }

  /** A Plankton called in by the Lanternfish, born beside it and already swimming. */
  function spawnMinion(x, y) {
    const m = free(creatures);
    if (!m) return;
    const a = random() * Math.PI * 2;
    m.active = true;
    m.kind = KIND_PLANKTON;
    m.x = Math.max(20, Math.min(FIELD.width - 20, x));
    m.y = Math.max(20, Math.min(FIELD.height - 20, y));
    m.vx = Math.cos(a) * 140;
    m.vy = Math.sin(a) * 140;
    m.hp = ENEMY.plankton.hp;
    m.radius = ENEMY.plankton.radius;
    m.t = 0;
    m.state = 0;
    m.fireTimer = 0;
    m.dashX = 0;
    m.dashY = 0;
    m.phase = random() * Math.PI * 2;
    m.minion = true;
  }

  /** The Lanternfish goes down: a big payout, a pearl fountain, and a
   * guaranteed power-up — the wave's reward for a long fight. */
  function downBoss() {
    const boss = state.boss;
    boss.active = false;
    state.bossesDown += 1;
    state.kills += 1;
    state.comboTimer = COMBO.window;
    if (state.combo < COMBO.max) state.combo += 1;
    const points = BOSS.score * state.combo;
    state.score += points;
    diver.lantern = LANTERN.max;
    fx.burst(boss.x, boss.y, '#ffd166', 46, 420);
    fx.burst(boss.x, boss.y, '#ffffff', 20, 300);
    fx.ring(boss.x, boss.y, '#ffd166');
    fx.ring(boss.x, boss.y, '#8ef2ff');
    fx.shake(16);
    fx.flash('#ffd166');
    fx.floater(boss.x, boss.y - 60, `LANTERNFISH DOWN  +${points}`, '#ffd166');
    fx.floater(FIELD.width / 2, FIELD.height / 2 - 90, 'THE TRENCH IS QUIET… FOR NOW', '#8ef2ff');
    dropPearls(boss.x, boss.y, BOSS.pearls);
    dropPowerup(boss.x, boss.y);
  }

  function fireHarpoon(angle) {
    const b = free(harpoons);
    if (!b) return;
    b.active = true;
    b.x = diver.x + Math.cos(angle) * (DIVER.radius + 6);
    b.y = diver.y + Math.sin(angle) * (DIVER.radius + 6);
    // Shots fly exactly where the lamp points: inheriting the diver's velocity
    // bends them sideways while strafing, so a shot would never land where
    // the diver aimed it.
    b.vx = Math.cos(angle) * DIVER.harpoonSpeed;
    b.vy = Math.sin(angle) * DIVER.harpoonSpeed;
    b.life = HARPOON.life;
  }

  /** The Riptide current's push at this moment, as an x/y vector. */
  function currentPush() {
    if (!state.riptide) return { x: 0, y: 0 };
    const a = state.currentAngle + Math.sin(state.elapsed * 0.35) * 0.9;
    return { x: Math.cos(a) * WAVE.currentPush, y: Math.sin(a) * WAVE.currentPush };
  }

  function killCreature(e, award) {
    const def = ENEMY[e.kind];
    e.active = false;
    state.kills += 1;
    if (award) {
      state.comboTimer = COMBO.window;
      if (state.combo < COMBO.max) state.combo += 1;
      const points = def.score * state.combo;
      state.score += points;
      diver.lantern = Math.min(LANTERN.max, diver.lantern + LANTERN.perKill);
      fx.floater(e.x, e.y, `+${points}`, def.color);
    }
    fx.burst(e.x, e.y, def.color, e.kind === KIND_JELLY ? 26 : 14, 260);
    dropPearls(e.x, e.y, def.pearls);
    if (award && random() < POWERUP.dropChance) dropPowerup(e.x, e.y);
    if (e.kind === KIND_JELLY) {
      for (let i = 0; i < 3; i += 1) {
        const m = free(creatures);
        if (!m) break;
        const a = (i / 3) * Math.PI * 2 + random() * 0.5;
        m.active = true;
        m.kind = KIND_PLANKTON;
        m.x = e.x + Math.cos(a) * 20;
        m.y = e.y + Math.sin(a) * 20;
        m.vx = Math.cos(a) * 120;
        m.vy = Math.sin(a) * 120;
        m.hp = 1;
        m.radius = ENEMY.plankton.radius;
        m.t = 0;
        m.state = 0;
        m.fireTimer = 0;
        m.phase = random() * Math.PI * 2;
        m.minion = false;
      }
    }
  }

  function hurtDiver(cause) {
    if (diver.invulnerable > 0 || diver.dashTimer > 0) return 0;
    if (diver.shield) {
      diver.shield = false;
      diver.invulnerable = 1.0;
      fx.ring(diver.x, diver.y, '#8ef2ff');
      fx.floater(diver.x, diver.y - 30, 'AEGIS HELD', '#8ef2ff');
      return EV_HIT;
    }
    state.lives -= 1;
    state.combo = 1;
    state.comboTimer = 0;
    diver.invulnerable = DIVER.invulnerable;
    fx.burst(diver.x, diver.y, '#ff6b7a', 22, 320);
    fx.shake(14);
    fx.flash('#ff6b7a');
    if (state.lives <= 0) {
      state.over = true;
      state.deathCause = cause;
      return EV_HIT | EV_OVER;
    }
    return EV_HIT;
  }

  /** The Lantern Burst: a full meter becomes a shockwave that clears every
   * ink orb and wounds everything near the diver. */
  function lanternBurst() {
    if (diver.lantern < LANTERN.max) return 0;
    diver.lantern = 0;
    state.bursts += 1;
    const r2 = LANTERN.burstRadius * LANTERN.burstRadius;
    for (const o of ink) {
      if (o.active) {
        o.active = false;
        fx.burst(o.x, o.y, '#c99aff', 4, 120);
      }
    }
    for (const e of creatures) {
      if (!e.active) continue;
      if (dist2(e.x, e.y, diver.x, diver.y) < r2) {
        e.hp -= LANTERN.burstDamage;
        fx.burst(e.x, e.y, '#ffe066', 8, 200);
        if (e.hp <= 0) killCreature(e, true);
      }
    }
    // The shockwave staggers the Lanternfish as well.
    if (state.boss.active && dist2(state.boss.x, state.boss.y, diver.x, diver.y) < r2) {
      fx.burst(state.boss.x, state.boss.y, '#ffe066', 10, 240);
      if (damageBoss(state.boss, LANTERN.burstDamage) === 'dead') downBoss();
    }
    fx.ring(diver.x, diver.y, '#ffe066');
    fx.flash('#ffe066');
    fx.shake(10);
    fx.floater(diver.x, diver.y - 44, 'LANTERN BURST', '#ffe066');
    return EV_BURST;
  }

  function stepDiver(dt, input, actions) {
    const cur = currentPush();
    if (diver.dashCooldown > 0) diver.dashCooldown = Math.max(0, diver.dashCooldown - dt);
    if (diver.dashTimer > 0) {
      // Mid-dash: the burst carries the diver, steering is locked out.
      diver.dashTimer -= dt;
      diver.vx = diver.dashX * DIVER.dashSpeed;
      diver.vy = diver.dashY * DIVER.dashSpeed;
    } else {
      diver.vx += input.mx * DIVER.accel * dt;
      diver.vy += input.my * DIVER.accel * dt;
      const damp = Math.exp(-DIVER.damping * dt);
      if (input.mx === 0) diver.vx *= damp;
      if (input.my === 0) diver.vy *= damp;
      const speed = Math.hypot(diver.vx, diver.vy);
      if (speed > DIVER.maxSpeed) {
        diver.vx = (diver.vx / speed) * DIVER.maxSpeed;
        diver.vy = (diver.vy / speed) * DIVER.maxSpeed;
      }
      if (actions.dash && diver.dashCooldown <= 0) {
        // Dash along the move direction, or where the lamp points when still.
        let dx = input.mx;
        let dy = input.my;
        if (dx === 0 && dy === 0) {
          dx = Math.cos(diver.angle);
          dy = Math.sin(diver.angle);
        }
        const len = Math.hypot(dx, dy) || 1;
        diver.dashX = dx / len;
        diver.dashY = dy / len;
        diver.dashTimer = DIVER.dashTime;
        diver.dashCooldown = DIVER.dashCooldown;
        diver.invulnerable = Math.max(diver.invulnerable, DIVER.dashTime + 0.1);
        fx.trail(diver.x, diver.y);
      }
    }
    // The current drags the diver along, dash or no dash.
    diver.vx += cur.x * dt * 0.6;
    diver.vy += cur.y * dt * 0.6;
    diver.x += diver.vx * dt;
    diver.y += diver.vy * dt;
    if (diver.x < DIVER.radius) { diver.x = DIVER.radius; diver.vx = Math.max(0, diver.vx); }
    if (diver.x > FIELD.width - DIVER.radius) { diver.x = FIELD.width - DIVER.radius; diver.vx = Math.min(0, diver.vx); }
    if (diver.y < DIVER.radius) { diver.y = DIVER.radius; diver.vy = Math.max(0, diver.vy); }
    if (diver.y > FIELD.height - DIVER.radius) { diver.y = FIELD.height - DIVER.radius; diver.vy = Math.min(0, diver.vy); }
    diver.angle = Math.atan2(input.aimY - diver.y, input.aimX - diver.x);
    if (diver.invulnerable > 0) diver.invulnerable = Math.max(0, diver.invulnerable - dt);
    if (diver.tripleTimer > 0) diver.tripleTimer = Math.max(0, diver.tripleTimer - dt);
    if (diver.rapidTimer > 0) diver.rapidTimer = Math.max(0, diver.rapidTimer - dt);
    if (diver.magnetTimer > 0) diver.magnetTimer = Math.max(0, diver.magnetTimer - dt);
    diver.fireTimer -= dt;
    if (input.firing && diver.fireTimer <= 0) {
      const interval = diver.rapidTimer > 0 ? DIVER.fireInterval / 2 : DIVER.fireInterval;
      diver.fireTimer = interval;
      if (diver.tripleTimer > 0) {
        fireHarpoon(diver.angle - 0.14);
        fireHarpoon(diver.angle);
        fireHarpoon(diver.angle + 0.14);
      } else {
        fireHarpoon(diver.angle);
      }
      fx.muzzle(diver.x + Math.cos(diver.angle) * (DIVER.radius + 6), diver.y + Math.sin(diver.angle) * (DIVER.radius + 6));
    }
    // Lamp glow trail.
    const speed = Math.hypot(diver.vx, diver.vy);
    if (speed > 60 && random() < 0.5) {
      fx.trail(diver.x - Math.cos(diver.angle) * DIVER.radius, diver.y - Math.sin(diver.angle) * DIVER.radius);
    }
  }

  function stepCreature(dt, e) {
    const def = ENEMY[e.kind];
    const dx = diver.x - e.x;
    const dy = diver.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    const cur = currentPush();
    e.t += dt;
    if (e.kind === KIND_PLANKTON) {
      e.vx += (dx / d) * def.speed * 1.6 * dt;
      e.vy += (dy / d) * def.speed * 1.6 * dt;
    } else if (e.kind === KIND_NEEDLE) {
      if (e.state === 0) {
        e.vx += (dx / d) * def.speed * 1.6 * dt;
        e.vy += (dy / d) * def.speed * 1.6 * dt;
        if (e.t > 1.6 + random() * 1.2 && d < 420) {
          e.state = 1;
          e.t = 0;
          e.dashX = dx / d;
          e.dashY = dy / d;
        }
      } else if (e.state === 1) {
        // Telegraph: hold still and flash.
        e.vx *= 0.9;
        e.vy *= 0.9;
        if (e.t > 0.45) {
          e.state = 2;
          e.t = 0;
          e.vx = e.dashX * def.dashSpeed;
          e.vy = e.dashY * def.dashSpeed;
        }
      } else if (e.t > 0.55) {
        e.state = 0;
        e.t = 0;
      }
    } else if (e.kind === KIND_SQUID) {
      const want = 280;
      const toward = d > want + 40 ? 1 : d < want - 40 ? -1 : 0;
      const strafe = Math.sin(e.t * 1.7) * 0.8;
      const px = -dy / d;
      const py = dx / d;
      e.vx += ((dx / d) * toward + px * strafe) * def.speed * 2 * dt;
      e.vy += ((dy / d) * toward + py * strafe) * def.speed * 2 * dt;
      e.fireTimer -= dt;
      if (e.fireTimer <= 0 && d < 560) {
        e.fireTimer = 2.4 + random() * 0.8;
        const o = free(ink);
        if (o) {
          o.active = true;
          o.x = e.x;
          o.y = e.y;
          o.vx = (dx / d) * INK.speed;
          o.vy = (dy / d) * INK.speed;
          o.life = INK.life;
          o.grazed = false;
        }
      }
    } else if (e.kind === KIND_GULPER) {
      // Fast and zigzagging: it weaves across its approach line.
      const wobble = Math.sin(e.t * 6 + e.phase) * 0.9;
      const px = -dy / d;
      const py = dx / d;
      e.vx += ((dx / d) + px * wobble) * def.speed * 1.6 * dt;
      e.vy += ((dy / d) + py * wobble) * def.speed * 1.6 * dt;
    } else {
      // Jelly: slow, relentless.
      e.vx += (dx / d) * def.speed * 1.6 * dt;
      e.vy += (dy / d) * def.speed * 1.6 * dt;
    }
    const es = Math.hypot(e.vx, e.vy);
    const cap = e.kind === KIND_NEEDLE && e.state === 2 ? ENEMY.needle.dashSpeed : def.speed * 1.6;
    if (es > cap) {
      e.vx = (e.vx / es) * cap;
      e.vy = (e.vy / es) * cap;
    }
    e.x += (e.vx + cur.x * 0.6) * dt;
    e.y += (e.vy + cur.y * 0.6) * dt;
    e.x = Math.max(e.radius, Math.min(FIELD.width - e.radius, e.x));
    e.y = Math.max(e.radius, Math.min(FIELD.height - e.radius, e.y));
  }

  function separateCreatures() {
    for (let i = 0; i < creatures.length; i += 1) {
      const a = creatures[i];
      if (!a.active) continue;
      for (let j = i + 1; j < creatures.length; j += 1) {
        const b = creatures[j];
        if (!b.active) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const min = a.radius + b.radius;
        const d2 = dx * dx + dy * dy;
        if (d2 > 0.01 && d2 < min * min) {
          const d = Math.sqrt(d2);
          const push = (min - d) / 2;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }
  }

  /**
   * One fixed step. `input` is { mx, my, aimX, aimY, firing } and `actions`
   * is { dash, burst }. `harmless` is the title screen's backdrop: things
   * drift but nothing touches the diver and nothing scores.
   */
  function step(dt, input, actions, harmless) {
    let events = 0;
    state.elapsed += dt;
    if (state.bannerTimer > 0) state.bannerTimer = Math.max(0, state.bannerTimer - dt);
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) state.combo = 1;
    }

    if (!harmless) {
      stepDiver(dt, input, actions);
      if (actions.burst) events |= lanternBurst();
      // The boss thinks for itself: orbit, telegraph, charge, call minions.
      if (state.boss.active) {
        const note = updateBoss(state.boss, dt, diver, {
          spawnMinion: (x, y) => spawnMinion(x, y),
          liveMinions: () => creatures.filter((e) => e.active && e.minion).length,
          floater: (x, y, text, color) => fx.floater(x, y, text, color),
          shake: (amount) => fx.shake(amount),
        });
        if (note === 'telegraph') {
          fx.floater(state.boss.x, state.boss.y - state.boss.radius - 16, 'BRACE!', '#ff6b7a');
        } else if (note === 'charge') {
          fx.shake(6);
        }
      }
    }

    // Waves: trickle the queue in, then wait for the field to clear.
    if (!harmless) {
      if (state.waveState === 'fight') {
        if (state.spawnQueue.length > 0) {
          state.spawnTimer -= dt;
          if (state.spawnTimer <= 0) {
            // A Riptide arrives as a ring bursting in, four at a time, not a
            // trickle: the wave should feel like a wave. From wave 3 on, the
            // ordinary waves arrive in pairs too, so the field stays busy.
            const burst = state.riptide ? 4 : state.wave >= 3 ? 2 : 1;
            for (let k = 0; k < burst && state.spawnQueue.length > 0; k += 1) {
              spawnCreature(state.spawnQueue.shift());
            }
            const interval = Math.max(WAVE.minSpawnInterval, WAVE.spawnInterval - state.wave * 0.05);
            state.spawnTimer = (state.riptide ? 1.5 : interval) * (0.7 + random() * 0.6);
          }
        } else if (!creatures.some((e) => e.active) && !state.boss.active) {
          const bonus = WAVE.clearBonus * state.wave;
          state.score += bonus;
          fx.floater(FIELD.width / 2, FIELD.height / 2 - 60, `WAVE ${state.wave} CLEAR  +${bonus}`, '#6ff2c4');
          fx.ring(FIELD.width / 2, FIELD.height / 2, '#6ff2c4');
          events |= EV_WAVE;
          state.waveState = 'breather';
          state.breather = WAVE.breather;
        }
      } else {
        state.breather -= dt;
        if (state.breather <= 0) startWave(state.wave + 1);
      }
    }

    // Harpoons.
    for (const b of harpoons) {
      if (!b.active) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0 || b.x < -20 || b.x > FIELD.width + 20 || b.y < -20 || b.y > FIELD.height + 20) b.active = false;
    }

    // Creatures move, then harpoons meet them.
    for (const e of creatures) {
      if (!e.active) continue;
      stepCreature(dt, e);
    }
    separateCreatures();

    if (!harmless) {
      for (const b of harpoons) {
        if (!b.active) continue;
        for (const e of creatures) {
          if (!e.active) continue;
          const rr = e.radius + HARPOON.radius;
          if (dist2(b.x, b.y, e.x, e.y) < rr * rr) {
            b.active = false;
            e.hp -= 1;
            fx.sparkHit(b.x, b.y);
            if (e.hp <= 0) {
              killCreature(e, true);
              events |= EV_KILL;
              if (e.kind === KIND_JELLY) fx.shake(6);
            }
            break;
          }
        }
      }
      // Harpoons meet the Lanternfish too: it is big, slow to fall, and
      // flashes on every hit so the player can feel the damage landing.
      const boss = state.boss;
      if (boss.active) {
        for (const b of harpoons) {
          if (!b.active) continue;
          const rr = boss.radius + HARPOON.radius;
          if (dist2(b.x, b.y, boss.x, boss.y) < rr * rr) {
            b.active = false;
            fx.sparkHit(b.x, b.y);
            fx.burst(b.x, b.y, '#ffd166', 3, 140);
            if (damageBoss(boss, 1) === 'dead') {
              downBoss();
              events |= EV_KILL;
            }
          }
        }
      }
    }

    // Ink orbs drift, graze, and threaten the diver.
    const cur = currentPush();
    for (const o of ink) {
      if (!o.active) continue;
      o.x += (o.vx + cur.x * 0.6) * dt;
      o.y += (o.vy + cur.y * 0.6) * dt;
      o.life -= dt;
      if (o.life <= 0 || o.x < -20 || o.x > FIELD.width + 20 || o.y < -20 || o.y > FIELD.height + 20) {
        o.active = false;
        continue;
      }
      if (harmless) continue;
      const rr = INK.radius + DIVER.radius;
      const d2 = dist2(o.x, o.y, diver.x, diver.y);
      if (d2 < rr * rr) {
        o.active = false;
        events |= hurtDiver('a squid’s ink');
        if (events & EV_OVER) return events;
      } else if (!o.grazed && d2 < INK.grazeRadius * INK.grazeRadius) {
        // A graze: the orb slipped past close enough to charge the Lantern.
        o.grazed = true;
        state.grazes += 1;
        diver.lantern = Math.min(LANTERN.max, diver.lantern + LANTERN.perGraze);
        const points = INK.grazePoints * state.combo;
        state.score += points;
        fx.floater(diver.x, diver.y - 30, `GRAZE +${points}`, '#c99aff');
        events |= EV_GRAZE;
      }
    }

    // Pearls drift, fade, magnetise and pay out. While the Pearl Magnet
    // lasts, they fly in from across the field and pay double.
    const magnetOn = !harmless && diver.magnetTimer > 0;
    const pullRange = magnetOn ? MAGNET.radius : 150;
    for (const s of pearls) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        continue;
      }
      const d2 = dist2(s.x, s.y, diver.x, diver.y);
      if (!harmless && d2 < pullRange * pullRange) {
        const d = Math.sqrt(d2) || 1;
        const pull = magnetOn ? MAGNET.pull : 900;
        s.vx += ((diver.x - s.x) / d) * pull * dt;
        s.vy += ((diver.y - s.y) / d) * pull * dt;
      } else {
        s.vx *= 0.98;
        s.vy *= 0.98;
      }
      s.x += (s.vx + cur.x * 0.4) * dt;
      s.y += (s.vy + cur.y * 0.4) * dt;
      if (!harmless && d2 < 28 * 28) {
        s.active = false;
        state.pearlsGot += 1;
        diver.lantern = Math.min(LANTERN.max, diver.lantern + LANTERN.perPearl);
        const points = COMBO.pearlPoints * state.combo * (magnetOn ? MAGNET.pointsMultiplier : 1);
        state.score += points;
        fx.floater(s.x, s.y, magnetOn ? `MAGNET +${points}` : `+${points}`, '#ffd54a');
        events |= EV_PEARL;
      }
    }

    // Power-ups drift down and grant their effect on touch.
    for (const p of powerups) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.y > FIELD.height - POWERUP.radius) p.vy = -Math.abs(p.vy) * 0.5;
      if (!harmless && dist2(p.x, p.y, diver.x, diver.y) < (POWERUP.radius + DIVER.radius) * (POWERUP.radius + DIVER.radius)) {
        p.active = false;
        let label = '';
        if (p.kind === 'triple') {
          diver.tripleTimer = POWERUP.tripleSeconds;
          label = 'TRIPLE HARPOON';
        } else if (p.kind === 'rapid') {
          diver.rapidTimer = POWERUP.rapidSeconds;
          label = 'RAPID FIRE';
        } else if (p.kind === 'magnet') {
          diver.magnetTimer = POWERUP.magnetSeconds;
          label = 'PEARL MAGNET';
        } else {
          diver.shield = true;
          label = 'AEGIS BUBBLE';
        }
        fx.floater(diver.x, diver.y - 34, label, '#8ef2ff');
        fx.ring(diver.x, diver.y, '#8ef2ff');
        events |= EV_POWERUP;
      }
    }

    // Creatures touch the diver.
    if (!harmless) {
      for (const e of creatures) {
        if (!e.active) continue;
        const rr = e.radius + DIVER.radius - 2;
        if (dist2(e.x, e.y, diver.x, diver.y) < rr * rr) {
          const cause = e.kind === KIND_PLANKTON ? 'a Plankton' : e.kind === KIND_NEEDLE ? 'a Needlefish' : e.kind === KIND_SQUID ? 'a Squid' : e.kind === KIND_JELLY ? 'a Jelly' : 'a Gulper';
          killCreature(e, false);
          events |= hurtDiver(cause);
          if (events & EV_OVER) return events;
        }
      }
      // The Lanternfish is a wall of teeth: touching it hurts, and it keeps
      // swimming — only harpoons (or a Burst) bring it down.
      const boss = state.boss;
      if (boss.active) {
        const rr = boss.radius + DIVER.radius - 2;
        if (dist2(boss.x, boss.y, diver.x, diver.y) < rr * rr) {
          events |= hurtDiver('the Lanternfish');
          if (events & EV_OVER) return events;
        }
      }
    }

    return events;
  }

  reset();
  return { state, reset, step, currentPush };
}
