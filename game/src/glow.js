// Juice, kept apart from the rules: explosion shards, lamp trails, floating
// score text, shockwave rings, screen shake and hit flashes, plus the slow
// bubbles that rise through the water. Everything is a fixed pool, allocated
// once; the world calls into it through the fx hooks.
import { FIELD } from './tuning.js';

const MAX_PARTICLES = 320;
const MAX_FLOATERS = 24;
const MAX_RINGS = 12;
const MAX_BUBBLES = 40;

export function createGlow() {
  const particles = [];
  for (let i = 0; i < MAX_PARTICLES; i += 1) {
    particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 2, color: '#ffffff', drag: 2 });
  }
  const floaters = [];
  for (let i = 0; i < MAX_FLOATERS; i += 1) {
    floaters.push({ active: false, x: 0, y: 0, life: 0, text: '', color: '#ffffff' });
  }
  const rings = [];
  for (let i = 0; i < MAX_RINGS; i += 1) {
    rings.push({ active: false, x: 0, y: 0, radius: 0, life: 0, color: '#ffffff' });
  }
  const bubbles = [];
  for (let i = 0; i < MAX_BUBBLES; i += 1) {
    bubbles.push({
      x: Math.random() * FIELD.width,
      y: Math.random() * FIELD.height,
      r: 1 + Math.random() * 3,
      speed: 12 + Math.random() * 26,
      wobble: Math.random() * Math.PI * 2,
    });
  }
  let shakeAmount = 0;
  let flashColor = null;
  let flashLife = 0;

  function free(pool) {
    for (let i = 0; i < pool.length; i += 1) if (!pool[i].active) return pool[i];
    return null;
  }

  function spawnParticle(x, y, vx, vy, life, size, color) {
    const p = free(particles) || particles[0];
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.life = life;
    p.max = life;
    p.size = size;
    p.color = color;
    p.drag = 2.2;
  }

  /** The hooks the world calls: burst, ring, floater, shake, flash, muzzle, trail, sparkHit. */
  const fx = {
    burst(x, y, color, n, speed) {
      for (let i = 0; i < n; i += 1) {
        const a = Math.random() * Math.PI * 2;
        const s = speed * (0.3 + Math.random() * 0.7);
        spawnParticle(x, y, Math.cos(a) * s, Math.sin(a) * s, 0.4 + Math.random() * 0.5, 2 + Math.random() * 3.5, color);
      }
      const ring = free(rings);
      if (ring) {
        ring.active = true;
        ring.x = x;
        ring.y = y;
        ring.radius = 6;
        ring.life = 0.35;
        ring.color = color;
      }
    },
    ring(x, y, color) {
      const ring = free(rings);
      if (!ring) return;
      ring.active = true;
      ring.x = x;
      ring.y = y;
      ring.radius = 10;
      ring.life = 0.6;
      ring.color = color;
    },
    floater(x, y, text, color) {
      const f = free(floaters) || floaters[0];
      f.active = true;
      // Keep the text on screen: a floater born at the field's edge would
      // otherwise paint half off the canvas.
      f.x = Math.max(46, Math.min(FIELD.width - 46, x));
      // Below the HUD band, so a score never paints over the score line or
      // the combo bar beneath it.
      f.y = Math.max(118, Math.min(FIELD.height - 12, y));
      f.life = 0.9;
      f.text = text;
      f.color = color;
    },
    shake(amount) {
      shakeAmount = Math.max(shakeAmount, amount);
    },
    flash(color) {
      flashColor = color;
      flashLife = 0.22;
    },
    muzzle(x, y) {
      spawnParticle(x, y, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60, 0.12, 3, '#ffe066');
    },
    trail(x, y) {
      spawnParticle(x, y, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, 0.35, 2.5, '#3fd2c9');
    },
    sparkHit(x, y) {
      spawnParticle(x, y, (Math.random() - 0.5) * 160, (Math.random() - 0.5) * 160, 0.18, 2, '#ffffff');
    },
    /** Advance every effect by dt; shake decays back to still, bubbles rise. */
    step(dt) {
      for (const p of particles) {
        if (!p.active) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          continue;
        }
        const damp = Math.exp(-p.drag * dt);
        p.vx *= damp;
        p.vy *= damp;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      for (const f of floaters) {
        if (!f.active) continue;
        f.life -= dt;
        f.y -= 42 * dt;
        if (f.life <= 0) f.active = false;
      }
      for (const r of rings) {
        if (!r.active) continue;
        r.life -= dt;
        r.radius += 340 * dt;
        if (r.life <= 0) r.active = false;
      }
      for (const b of bubbles) {
        b.y -= b.speed * dt;
        b.wobble += dt * 2;
        b.x += Math.sin(b.wobble) * 8 * dt;
        if (b.y < -6) {
          b.y = FIELD.height + 6;
          b.x = Math.random() * FIELD.width;
        }
      }
      shakeAmount *= Math.exp(-7 * dt);
      if (shakeAmount < 0.3) shakeAmount = 0;
      if (flashLife > 0) flashLife -= dt;
    },
    /** The current shake offset, in pixels. */
    shakeOffset() {
      if (shakeAmount === 0) return { x: 0, y: 0 };
      return {
        x: (Math.random() - 0.5) * shakeAmount,
        y: (Math.random() - 0.5) * shakeAmount,
      };
    },
    /** Draw every live effect; the caller has already set the field transform. */
    draw(context) {
      for (const b of bubbles) {
        context.globalAlpha = 0.28;
        context.strokeStyle = '#9fd8ff';
        context.lineWidth = 1;
        context.beginPath();
        context.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        context.stroke();
      }
      context.globalAlpha = 1;
      for (const r of rings) {
        if (!r.active) continue;
        context.globalAlpha = Math.max(0, r.life / 0.6);
        context.strokeStyle = r.color;
        context.lineWidth = 3;
        context.beginPath();
        context.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
        context.stroke();
      }
      context.globalAlpha = 1;
      for (const p of particles) {
        if (!p.active) continue;
        context.globalAlpha = Math.max(0, p.life / p.max);
        context.fillStyle = p.color;
        context.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      context.globalAlpha = 1;
      context.textAlign = 'center';
      context.textBaseline = 'alphabetic';
      for (const f of floaters) {
        if (!f.active) continue;
        context.globalAlpha = Math.min(1, f.life / 0.45);
        context.font = `700 ${f.text.length > 12 ? 20 : 24}px system-ui, sans-serif`;
        context.fillStyle = f.color;
        context.fillText(f.text, f.x, f.y);
      }
      context.globalAlpha = 1;
      if (flashLife > 0 && flashColor) {
        context.globalAlpha = (flashLife / 0.22) * 0.16;
        context.fillStyle = flashColor;
        context.fillRect(0, 0, FIELD.width, FIELD.height);
        context.globalAlpha = 1;
      }
    },
  };
  return fx;
}
