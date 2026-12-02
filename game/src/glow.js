// Juice, kept apart from the rules: the sparks of a kill, the shockwaves,
// the score text that rises and fades, the lamp trail, screen shake, hit
// flashes, and the bubbles that never stop rising through the water.
//
// Everything lives in ring buffers: when a buffer is full the oldest entry
// is overwritten instead of scanned for, so spawning an effect is always
// one cheap write and nothing here ever allocates while the game runs.
// Bubbles are different — they are not spawned at all, they are a function
// of time, so the water is always full of them for free.
import { FIELD } from './tuning.js';

const SPARKS = 320;
const TEXTS = 24;
const WAVES = 12;
const MOTES = 44;

/** Pick a slot in a ring buffer and move the cursor on. */
function nextSlot(buffer, cursor) {
  const slot = cursor.value;
  cursor.value = (cursor.value + 1) % buffer.length;
  return buffer[slot];
}

function scatterSparks(sparks, cursor, x, y, color, count, speed, life, size) {
  for (let i = 0; i < count; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.25 + Math.random() * 0.75);
    const p = nextSlot(sparks, cursor);
    p.x = x;
    p.y = y;
    p.vx = Math.cos(a) * s;
    p.vy = Math.sin(a) * s;
    p.ttl = life * (0.6 + Math.random() * 0.7);
    p.peak = p.ttl;
    p.size = size * (0.6 + Math.random() * 0.8);
    p.color = color;
    // Shards are lighter than water: they float up a touch as they fade.
    p.lift = 26 + Math.random() * 40;
  }
}

export function createGlow() {
  // Sparks: explosion shards and the lamp's trail share one buffer.
  const sparks = [];
  for (let i = 0; i < SPARKS; i += 1) {
    sparks.push({ x: 0, y: 0, vx: 0, vy: 0, ttl: 0, peak: 1, size: 2, color: '#ffffff', lift: 0 });
  }
  const sparkCursor = { value: 0 };

  // Rising score texts.
  const texts = [];
  for (let i = 0; i < TEXTS; i += 1) {
    texts.push({ x: 0, y: 0, ttl: 0, peak: 1, label: '', color: '#ffffff' });
  }
  const textCursor = { value: 0 };

  // Expanding shockwave rings.
  const waves = [];
  for (let i = 0; i < WAVES; i += 1) {
    waves.push({ x: 0, y: 0, from: 0, to: 0, ttl: 0, peak: 1, color: '#ffffff', width: 3 });
  }
  const waveCursor = { value: 0 };

  // Ambient bubbles: a seed each. Their height comes from the clock, so a
  // bubble never needs updating — it just is, wherever the time says.
  const motes = [];
  for (let i = 0; i < MOTES; i += 1) {
    motes.push({
      seed: Math.random(),
      lane: Math.random() * FIELD.width,
      size: 1 + Math.random() * 3,
      rise: 12 + Math.random() * 26,
      sway: 0.5 + Math.random() * 1.5,
    });
  }

  // Screen shake and the full-screen hit flash, both decaying to nothing.
  const tremor = { power: 0 };
  const veil = { color: '#ffffff', ttl: 0, peak: 0.22 };
  let clock = 0;

  function pushWave(x, y, from, to, seconds, color, width) {
    const w = nextSlot(waves, waveCursor);
    w.x = x;
    w.y = y;
    w.from = from;
    w.to = to;
    w.ttl = seconds;
    w.peak = seconds;
    w.color = color;
    w.width = width;
  }

  function pushText(x, y, label, color) {
    const t = nextSlot(texts, textCursor);
    t.x = Math.max(46, Math.min(FIELD.width - 46, x));
    // Below the HUD band, so a score never paints over the score line.
    t.y = Math.max(118, Math.min(FIELD.height - 12, y));
    t.ttl = 0.9;
    t.peak = 0.9;
    t.label = label;
    t.color = color;
  }

  /** The hooks the world calls: burst, ring, floater, shake, flash, muzzle, trail, sparkHit. */
  const fx = {
    burst(x, y, color, n, speed) {
      scatterSparks(sparks, sparkCursor, x, y, color, n, speed, 0.65, 3);
      pushWave(x, y, 6, 70, 0.35, color, 3);
    },
    ring(x, y, color) {
      pushWave(x, y, 10, 260, 0.6, color, 3);
    },
    floater(x, y, text, color) {
      pushText(x, y, text, color);
    },
    shake(amount) {
      if (amount > tremor.power) tremor.power = amount;
    },
    flash(color) {
      veil.color = color;
      veil.ttl = 0.22;
      veil.peak = 0.22;
    },
    muzzle(x, y) {
      scatterSparks(sparks, sparkCursor, x, y, '#ffe066', 1, 60, 0.12, 3);
    },
    trail(x, y) {
      scatterSparks(sparks, sparkCursor, x, y, '#3fd2c9', 1, 30, 0.35, 2.5);
    },
    sparkHit(x, y) {
      scatterSparks(sparks, sparkCursor, x, y, '#ffffff', 1, 160, 0.18, 2);
    },
    /** Advance every effect by dt; shake falls off, bubbles need no work. */
    step(dt) {
      clock += dt;
      for (const p of sparks) {
        if (p.ttl <= 0) continue;
        p.ttl -= dt;
        if (p.ttl <= 0) continue;
        const keep = Math.exp(-2.2 * dt);
        p.vx *= keep;
        p.vy = p.vy * keep - p.lift * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      for (const t of texts) {
        if (t.ttl <= 0) continue;
        t.ttl -= dt;
        t.y -= 42 * dt;
      }
      for (const w of waves) {
        if (w.ttl <= 0) continue;
        w.ttl -= dt;
      }
      tremor.power *= Math.exp(-7 * dt);
      if (tremor.power < 0.3) tremor.power = 0;
      if (veil.ttl > 0) veil.ttl -= dt;
    },
    /** The current shake offset, in pixels. */
    shakeOffset() {
      if (tremor.power === 0) return { x: 0, y: 0 };
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * tremor.power;
      return { x: Math.cos(a) * r, y: Math.sin(a) * r };
    },
    /** Draw every live effect; the caller has already set the field transform. */
    draw(context) {
      // Bubbles first, behind everything: each one rises on its own loop,
      // swaying side to side as it climbs.
      context.lineWidth = 1;
      context.strokeStyle = '#9fd8ff';
      for (const m of motes) {
        const span = FIELD.height + 12;
        const risen = (m.seed * span + clock * m.rise) % span;
        const y = FIELD.height + 6 - risen;
        const x = m.lane + Math.sin(clock * m.sway + m.seed * Math.PI * 2) * 6;
        context.globalAlpha = 0.28;
        context.beginPath();
        context.arc(x, y, m.size, 0, Math.PI * 2);
        context.stroke();
      }
      context.globalAlpha = 1;
      // Shockwaves: a circle growing from `from` to `to` over its life.
      for (const w of waves) {
        if (w.ttl <= 0) continue;
        const gone = 1 - w.ttl / w.peak;
        const radius = w.from + (w.to - w.from) * gone;
        context.globalAlpha = Math.max(0, w.ttl / w.peak);
        context.strokeStyle = w.color;
        context.lineWidth = w.width;
        context.beginPath();
        context.arc(w.x, w.y, radius, 0, Math.PI * 2);
        context.stroke();
      }
      context.globalAlpha = 1;
      // Sparks: a bright core with a soft halo, shrinking as they fade.
      for (const p of sparks) {
        if (p.ttl <= 0) continue;
        const fade = Math.max(0, p.ttl / p.peak);
        context.globalAlpha = fade * 0.35;
        context.fillStyle = p.color;
        context.beginPath();
        context.arc(p.x, p.y, p.size * 1.9, 0, Math.PI * 2);
        context.fill();
        context.globalAlpha = fade;
        context.beginPath();
        context.arc(p.x, p.y, p.size * 0.7, 0, Math.PI * 2);
        context.fill();
      }
      context.globalAlpha = 1;
      // Rising score text, popping in a touch larger than it settles.
      context.textAlign = 'center';
      context.textBaseline = 'alphabetic';
      for (const t of texts) {
        if (t.ttl <= 0) continue;
        const born = 1 - t.ttl / t.peak;
        const size = (t.label.length > 12 ? 20 : 24) * (born < 0.15 ? 1.15 : 1);
        context.globalAlpha = Math.min(1, t.ttl / 0.45);
        context.font = `700 ${size}px system-ui, sans-serif`;
        context.fillStyle = t.color;
        context.fillText(t.label, t.x, t.y);
      }
      context.globalAlpha = 1;
      if (veil.ttl > 0) {
        context.globalAlpha = (veil.ttl / veil.peak) * 0.16;
        context.fillStyle = veil.color;
        context.fillRect(0, 0, FIELD.width, FIELD.height);
        context.globalAlpha = 1;
      }
    },
  };
  return fx;
}
