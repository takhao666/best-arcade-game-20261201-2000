// Drawing only: the world's state and the current screen in, pixels out. The
// 1280x720 playfield is scaled to fit the window and centred, the margin filled
// with the backdrop colour. Every sprite is drawn from code — no image files —
// so the look is the same on any machine. The HUD is always on screen: score
// top-centre, wave top-left, lives top-right, the Lantern meter bottom-right.
import { createSeededRandom } from './rng.js';
import { BOSS, ENEMY, FIELD, FONT, LANTERN, LIVES, MAGNET, PALETTE, DIVER, POWERUP } from './tuning.js';
import { KIND_GULPER, KIND_JELLY, KIND_NEEDLE, KIND_SQUID } from './abyss.js';
import { BOSS_TELEGRAPH, bossEnraged } from './boss.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 680, top: 150, line: 32, bottom: 76 };
const CREATURE_COLORS = { plankton: '#6ff2c4', needle: '#ffb454', squid: '#c99aff', jelly: '#5fd4ff', gulper: '#ff6b9d' };

export function createPainter(canvas, fx) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  // One fixed field of marine snow, so the backdrop never jumps between frames.
  const snow = [];
  const snowRandom = createSeededRandom(20261);
  for (let i = 0; i < 130; i += 1) {
    snow.push({
      x: snowRandom() * FIELD.width,
      y: snowRandom() * FIELD.height,
      r: 0.6 + snowRandom() * 1.8,
      phase: snowRandom() * Math.PI * 2,
      speed: 0.4 + snowRandom() * 1.2,
    });
  }
  const glows = [
    { x: 260, y: 140, r: 280, color: PALETTE.deepA },
    { x: 1060, y: 580, r: 320, color: PALETTE.deepB },
    { x: 1040, y: 110, r: 210, color: PALETTE.deepC },
    { x: 160, y: 610, r: 230, color: PALETTE.deepC },
  ];
  // Rocky outcrops along the trench floor, drawn as one fixed silhouette.
  const rocks = [];
  const rockRandom = createSeededRandom(771);
  let rx = -40;
  while (rx < FIELD.width + 40) {
    const w = 90 + rockRandom() * 150;
    rocks.push({ x: rx, w, h: 26 + rockRandom() * 58 });
    rx += w * 0.7;
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, weight) {
    context.font = `${weight || 400} ${size}px ${FONT}`;
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function poly(points) {
    context.beginPath();
    context.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i += 1) context.lineTo(points[i][0], points[i][1]);
    context.closePath();
  }

  function drawBackdrop(state, time) {
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    for (const g of glows) {
      const grad = context.createRadialGradient(g.x, g.y, 0, g.x, g.y, g.r);
      grad.addColorStop(0, g.color);
      grad.addColorStop(1, 'rgba(4,16,30,0)');
      context.fillStyle = grad;
      context.fillRect(g.x - g.r, g.y - g.r, g.r * 2, g.r * 2);
    }
    // God rays slanting down from the surface.
    context.save();
    context.globalAlpha = 0.5;
    for (let i = 0; i < 4; i += 1) {
      const x0 = 180 + i * 300 + Math.sin(time * 0.12 + i * 2) * 24;
      context.fillStyle = PALETTE.ray;
      context.beginPath();
      context.moveTo(x0, 0);
      context.lineTo(x0 + 120, 0);
      context.lineTo(x0 + 260, FIELD.height);
      context.lineTo(x0 + 60, FIELD.height);
      context.closePath();
      context.fill();
    }
    context.restore();
    context.strokeStyle = PALETTE.grid;
    context.lineWidth = 1;
    for (let x = 0; x <= FIELD.width; x += 80) {
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, FIELD.height);
      context.stroke();
    }
    for (let y = 0; y <= FIELD.height; y += 80) {
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(FIELD.width, y);
      context.stroke();
    }
    for (const s of snow) {
      const tw = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(time * s.speed + s.phase));
      context.globalAlpha = tw;
      context.fillStyle = '#bcd8ee';
      context.fillRect(s.x - s.r / 2, s.y - s.r / 2, s.r, s.r);
    }
    context.globalAlpha = 1;
    // Trench floor.
    context.fillStyle = '#050d18';
    for (const r of rocks) {
      context.beginPath();
      context.moveTo(r.x, FIELD.height);
      context.lineTo(r.x + r.w * 0.2, FIELD.height - r.h);
      context.lineTo(r.x + r.w * 0.55, FIELD.height - r.h * 0.75);
      context.lineTo(r.x + r.w * 0.85, FIELD.height - r.h * 0.9);
      context.lineTo(r.x + r.w, FIELD.height);
      context.closePath();
      context.fill();
    }
    // The Riptide current, drawn as drifting streaks while it runs.
    if (state.riptide) {
      const push = { x: Math.cos(state.currentAngle + Math.sin(time * 0.35) * 0.9), y: Math.sin(state.currentAngle + Math.sin(time * 0.35) * 0.9) };
      context.strokeStyle = 'rgba(95, 212, 255, 0.35)';
      context.lineWidth = 2;
      for (let i = 0; i < 14; i += 1) {
        const bx = ((i * 173 + time * 90) % (FIELD.width + 200)) - 100;
        const by = (i * 97) % FIELD.height;
        context.beginPath();
        context.moveTo(bx, by);
        context.lineTo(bx + push.x * 46, by + push.y * 46);
        context.stroke();
      }
    }
  }

  function drawPearls(state, time) {
    for (const s of state.pearls) {
      if (!s.active) continue;
      const blink = s.life < 1 ? (Math.floor(time * 8) % 2 === 0 ? 1 : 0.25) : 1;
      context.globalAlpha = blink;
      context.fillStyle = '#ffd54a';
      context.beginPath();
      context.arc(s.x, s.y, 6, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#fff8d6';
      context.beginPath();
      context.arc(s.x, s.y, 2.6, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawPowerups(state, time) {
    for (const p of state.powerups) {
      if (!p.active) continue;
      const bob = Math.sin(time * 4 + p.x) * 3;
      context.save();
      context.translate(p.x, p.y + bob);
      context.fillStyle = '#081426';
      context.strokeStyle = '#8ef2ff';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(0, 0, POWERUP.radius, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      const label = p.kind === 'triple' ? '3' : p.kind === 'rapid' ? '»' : p.kind === 'magnet' ? 'M' : 'A';
      text(label, 0, 6, 18, '#8ef2ff', 'center', 800);
      context.restore();
    }
  }

  function drawInk(state) {
    for (const o of state.ink) {
      if (!o.active) continue;
      context.fillStyle = o.grazed ? '#8f6fc9' : '#c99aff';
      context.beginPath();
      context.arc(o.x, o.y, 8, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.arc(o.x, o.y, 3.5, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawCreatures(state, time) {
    for (const e of state.creatures) {
      if (!e.active) continue;
      const color = CREATURE_COLORS[e.kind];
      const telegraph = e.kind === KIND_NEEDLE && e.state === 1;
      const flash = telegraph && Math.floor(time * 12) % 2 === 0;
      context.save();
      context.translate(e.x, e.y);
      if (e.kind === KIND_NEEDLE) {
        const a = Math.atan2(e.vy, e.vx);
        context.rotate(Number.isFinite(a) ? a : 0);
        context.fillStyle = flash ? '#ffffff' : color;
        poly([[18, 0], [-12, -8], [-6, 0], [-12, 8]]);
        context.fill();
        context.fillStyle = '#3a2200';
        context.beginPath();
        context.arc(4, 0, 2.5, 0, Math.PI * 2);
        context.fill();
      } else if (e.kind === KIND_SQUID) {
        context.rotate(time * 0.8);
        context.fillStyle = color;
        poly([[0, -18], [16, -9], [16, 9], [0, 18], [-16, 9], [-16, -9]]);
        context.fill();
        context.fillStyle = '#241040';
        poly([[0, -8], [7, -4], [7, 4], [0, 8], [-7, 4], [-7, -4]]);
        context.fill();
        // Tentacles trailing behind the spin.
        context.strokeStyle = color;
        context.lineWidth = 2;
        for (let i = -1; i <= 1; i += 1) {
          context.beginPath();
          context.moveTo(i * 6, 12);
          context.quadraticCurveTo(i * 10, 22, i * 6 + Math.sin(time * 5 + i) * 4, 28);
          context.stroke();
        }
      } else if (e.kind === KIND_JELLY) {
        context.rotate(Math.sin(time * 0.6 + e.phase) * 0.15);
        const pulse = 1 + Math.sin(time * 3 + e.phase) * 0.08;
        context.scale(pulse, pulse);
        context.fillStyle = color;
        context.beginPath();
        context.arc(0, -6, 22, Math.PI, 0);
        context.closePath();
        context.fill();
        context.strokeStyle = color;
        context.lineWidth = 2;
        for (let i = -2; i <= 2; i += 1) {
          context.beginPath();
          context.moveTo(i * 8, 14);
          context.quadraticCurveTo(i * 10 + Math.sin(time * 4 + i) * 5, 26, i * 8, 36);
          context.stroke();
        }
        context.fillStyle = '#062a2a';
        context.beginPath();
        context.arc(-7, -8, 2.5, 0, Math.PI * 2);
        context.arc(7, -8, 2.5, 0, Math.PI * 2);
        context.fill();
      } else if (e.kind === KIND_GULPER) {
        const a = Math.atan2(e.vy, e.vx);
        context.rotate(Number.isFinite(a) ? a : 0);
        context.fillStyle = color;
        context.beginPath();
        context.ellipse(0, 0, 16, 10, 0, 0, Math.PI * 2);
        context.fill();
        // The gulper's open mouth.
        context.fillStyle = '#2a0013';
        context.beginPath();
        context.ellipse(10, 0, 6, 5, 0, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = '#ffffff';
        poly([[14, -3], [20, 0], [14, 3]]);
        context.fill();
        context.fillStyle = '#ffffff';
        context.beginPath();
        context.arc(-4, -4, 2, 0, Math.PI * 2);
        context.fill();
      } else {
        // Plankton: a four-point glow drifting after the lamp.
        context.rotate(time * 1.2 + e.x);
        context.fillStyle = color;
        poly([[0, -15], [11, 0], [0, 15], [-11, 0]]);
        context.fill();
        context.fillStyle = '#ffffff';
        context.beginPath();
        context.arc(0, 0, 3.5, 0, Math.PI * 2);
        context.fill();
      }
      context.restore();
      // Tough creatures show their remaining health as pips, so a player can
      // tell a two-hit Squid from a one-hit Plankton at a glance.
      const maxHp = ENEMY[e.kind].hp;
      if (maxHp > 1) {
        const w = maxHp * 10 - 4;
        for (let i = 0; i < maxHp; i += 1) {
          context.fillStyle = i < e.hp ? color : 'rgba(255,255,255,0.25)';
          context.beginPath();
          context.arc(e.x - w / 2 + i * 10 + 3, e.y + e.radius + 10, 3, 0, Math.PI * 2);
          context.fill();
        }
      }
      if (telegraph) {
        context.strokeStyle = 'rgba(255,180,84,0.7)';
        context.lineWidth = 2;
        context.beginPath();
        context.arc(e.x, e.y, e.radius + 8 + Math.sin(time * 10) * 2, 0, Math.PI * 2);
        context.stroke();
      }
    }
  }

  /** The Lanternfish boss: a huge anglerfish with a glowing lure, a jaw full
   * of teeth and a tail that beats as it circles. It flashes white while it
   * telegraphs its charge and burns red once it is enraged. */
  function drawBoss(state, time) {
    const boss = state.boss;
    if (!boss || !boss.active) return;
    const frantic = bossEnraged(boss);
    const telegraph = boss.phase === BOSS_TELEGRAPH;
    const flash = (telegraph && Math.floor(time * 14) % 2 === 0) || boss.hitFlash > 0;
    const body = flash ? '#ffffff' : frantic ? '#ff8a5c' : '#ffd166';
    const belly = flash ? '#ffffff' : frantic ? '#a33d21' : '#7a5a1d';
    const aim = Math.atan2(state.diver.y - boss.y, state.diver.x - boss.x);
    const face = Math.abs(boss.vx) + Math.abs(boss.vy) > 20
      ? Math.atan2(boss.vy, boss.vx)
      : aim;
    // A warning ring while it telegraphs: the charge is coming.
    if (telegraph) {
      context.strokeStyle = `rgba(255,107,122,${0.5 + 0.4 * Math.sin(time * 16)})`;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(boss.x, boss.y, boss.radius + 14 + Math.sin(time * 12) * 3, 0, Math.PI * 2);
      context.stroke();
    }
    context.save();
    context.translate(boss.x, boss.y);
    context.rotate(face);
    const beat = Math.sin(time * (frantic ? 9 : 5)) * 0.12;
    // Tail fin, beating.
    context.fillStyle = belly;
    context.beginPath();
    context.moveTo(-34, 0);
    context.lineTo(-58, -20 - beat * 40);
    context.lineTo(-58, 20 + beat * 40);
    context.closePath();
    context.fill();
    // Dorsal spikes.
    context.fillStyle = body;
    for (let i = 0; i < 3; i += 1) {
      const sx = -18 + i * 14;
      context.beginPath();
      context.moveTo(sx - 6, -20);
      context.lineTo(sx, -32);
      context.lineTo(sx + 6, -20);
      context.closePath();
      context.fill();
    }
    // Body: a heavy oval, darker on the belly side.
    context.fillStyle = body;
    context.beginPath();
    context.ellipse(0, 0, 46, 30, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = belly;
    context.beginPath();
    context.ellipse(2, 12, 38, 15, 0, 0, Math.PI);
    context.fill();
    // The jaw: an open crescent full of teeth.
    context.fillStyle = '#2a0e02';
    context.beginPath();
    context.ellipse(28, 6, 18, 12, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#ffffff';
    for (let i = 0; i < 5; i += 1) {
      const tx = 16 + i * 7;
      context.beginPath();
      context.moveTo(tx, -3);
      context.lineTo(tx + 3.5, 3);
      context.lineTo(tx + 7, -3);
      context.closePath();
      context.fill();
    }
    // Eye, always watching the lamp.
    context.fillStyle = frantic ? '#ff2e2e' : '#fffbe0';
    context.beginPath();
    context.arc(16, -12, 5, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#1a0e00';
    context.beginPath();
    context.arc(17, -12, 2.4, 0, Math.PI * 2);
    context.fill();
    // The lure: a stalk curving up from the head with a pulsing bulb.
    const glow = 0.7 + 0.3 * Math.sin(time * (frantic ? 8 : 3.5));
    context.strokeStyle = body;
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(8, -26);
    context.quadraticCurveTo(22, -44, 34, -40);
    context.stroke();
    context.save();
    context.shadowColor = '#ffe066';
    context.shadowBlur = 22 * glow;
    context.fillStyle = '#ffe066';
    context.beginPath();
    context.arc(36, -40, 7 * glow + 2, 0, Math.PI * 2);
    context.fill();
    context.restore();
    context.restore();
    // Health pips above the boss, like the other tough creatures — only more of them.
    const maxHp = boss.maxHp;
    const shown = Math.min(maxHp, 13);
    const w = shown * 10 - 4;
    for (let i = 0; i < shown; i += 1) {
      const filled = Math.ceil((boss.hp / maxHp) * shown);
      context.fillStyle = i < filled ? (frantic ? '#ff6b7a' : '#ffd166') : 'rgba(255,255,255,0.25)';
      context.beginPath();
      context.arc(boss.x - w / 2 + i * 10 + 3, boss.y - boss.radius - 14, 3, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawHarpoons(state) {
    for (const b of state.harpoons) {
      if (!b.active) continue;
      // A bolt, not a dot: elongated along its flight, so a shot reads as a
      // shot even at a glance.
      const angle = Math.atan2(b.vy, b.vx);
      context.save();
      context.translate(b.x, b.y);
      context.rotate(angle);
      context.shadowColor = '#ffe066';
      context.shadowBlur = 8;
      context.fillStyle = '#ffe066';
      context.beginPath();
      context.roundRect(-8, -2.5, 16, 5, 2.5);
      context.fill();
      context.shadowBlur = 0;
      context.fillStyle = '#fffbe0';
      context.beginPath();
      context.roundRect(-4, -1.2, 9, 2.4, 1.2);
      context.fill();
      context.restore();
    }
  }

  /** A pulsing chevron at the field's edge for a creature still swimming in
   * from outside it: the threat is readable before it arrives. */
  function drawSpawnTelegraphs(state, time) {
    for (const e of state.creatures) {
      if (!e.active) continue;
      if (e.x >= 0 && e.x <= FIELD.width && e.y >= 0 && e.y <= FIELD.height) continue;
      const cx = Math.max(14, Math.min(FIELD.width - 14, e.x));
      const cy = Math.max(14, Math.min(FIELD.height - 14, e.y));
      const inward = Math.atan2(FIELD.height / 2 - e.y, FIELD.width / 2 - e.x);
      const pulse = 0.55 + 0.45 * Math.sin(time * 10);
      context.save();
      context.translate(cx, cy);
      context.rotate(inward);
      context.globalAlpha = pulse;
      context.fillStyle = CREATURE_COLORS[e.kind];
      poly([[12, 0], [-8, -9], [-3, 0], [-8, 9]]);
      context.fill();
      context.restore();
    }
    context.globalAlpha = 1;
  }

  function drawDiver(state, time) {
    const p = state.diver;
    const blink = p.invulnerable > 0 && p.dashTimer <= 0 && Math.floor(time * 12) % 2 === 0;
    // The lamp's cone: a soft wedge of light where the diver is looking.
    context.save();
    context.translate(p.x, p.y);
    context.rotate(p.angle);
    const cone = context.createLinearGradient(0, 0, 260, 0);
    cone.addColorStop(0, 'rgba(142, 242, 255, 0.14)');
    cone.addColorStop(1, 'rgba(142, 242, 255, 0)');
    context.fillStyle = cone;
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(260, -52);
    context.lineTo(260, 52);
    context.closePath();
    context.fill();
    context.restore();
    if (blink) return;
    context.save();
    context.translate(p.x, p.y);
    context.rotate(p.angle);
    context.shadowColor = PALETTE.diver;
    context.shadowBlur = 18;
    context.fillStyle = PALETTE.diver;
    poly([[20, 0], [-12, -12], [-6, 0], [-12, 12]]);
    context.fill();
    context.shadowBlur = 0;
    context.fillStyle = PALETTE.diverCore;
    poly([[10, 0], [-6, -5], [-2, 0], [-6, 5]]);
    context.fill();
    // The lamp bulb at the nose.
    context.fillStyle = '#fffbe0';
    context.beginPath();
    context.arc(20, 0, 4, 0, Math.PI * 2);
    context.fill();
    context.restore();
    if (p.shield) {
      context.strokeStyle = 'rgba(142,242,255,0.85)';
      context.lineWidth = 2.5;
      context.beginPath();
      context.arc(p.x, p.y, DIVER.radius + 9 + Math.sin(time * 5) * 1.5, 0, Math.PI * 2);
      context.stroke();
    }
    // The Pearl Magnet's pull, drawn as a faint golden ring: everything
    // inside it is on its way to the diver.
    if (p.magnetTimer > 0) {
      context.save();
      context.strokeStyle = `rgba(255,213,74,${0.16 + 0.08 * Math.sin(time * 6)})`;
      context.lineWidth = 2;
      context.setLineDash([10, 14]);
      context.lineDashOffset = -time * 40;
      context.beginPath();
      context.arc(p.x, p.y, MAGNET.radius, 0, Math.PI * 2);
      context.stroke();
      context.restore();
      context.strokeStyle = 'rgba(255,213,74,0.55)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(p.x, p.y, DIVER.radius + 22 + Math.sin(time * 5) * 2, 0, Math.PI * 2);
      context.stroke();
    }
    // Dash cooldown: a small ring under the diver while it recharges.
    if (p.dashCooldown > 0 && p.dashTimer <= 0) {
      const frac = 1 - p.dashCooldown / DIVER.dashCooldown;
      context.strokeStyle = 'rgba(142,242,255,0.5)';
      context.lineWidth = 3;
      context.beginPath();
      context.arc(p.x, p.y, DIVER.radius + 16, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      context.stroke();
    }
    if (p.dashTimer > 0) {
      context.strokeStyle = 'rgba(255,255,255,0.9)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(p.x, p.y, DIVER.radius + 6, 0, Math.PI * 2);
      context.stroke();
    }
  }

  function drawHud(state) {
    const p = state.diver;
    context.textBaseline = 'top';
    // Score, top-centre, big.
    text(`SCORE ${state.score}`, FIELD.width / 2, 14, 30, PALETTE.text, 'center', 800);
    text(`BEST ${Math.max(state.best, state.score)}`, FIELD.width / 2, 50, 16, PALETTE.muted, 'center');
    if (state.combo > 1) {
      text(`COMBO x${state.combo}`, FIELD.width / 2, 72, 17, PALETTE.combo, 'center', 800);
      const w = 120;
      const x = FIELD.width / 2 - w / 2;
      context.fillStyle = '#1c2f42';
      context.fillRect(x, 94, w, 5);
      context.fillStyle = PALETTE.combo;
      context.fillRect(x, 94, w * Math.max(0, state.comboTimer / 2.5), 5);
    }
    // Wave, top-left.
    text(`WAVE ${state.wave}${state.riptide ? ' — RIPTIDE' : ''}`, 24, 18, 26, PALETTE.text, 'left', 800);
    if (state.waveState === 'breather') {
      text(`NEXT WAVE IN ${Math.ceil(state.breather)}`, 24, 52, 16, PALETTE.ok, 'left', 700);
    } else {
      text(`${state.kills} DOWN`, 24, 52, 16, PALETTE.muted, 'left');
    }
    // Divers (lives), top-right, as little subs.
    const label = 'DIVERS';
    text(label, FIELD.width - 24 - LIVES * 34, 22, 18, PALETTE.muted, 'right', 700);
    for (let life = 0; life < LIVES; life += 1) {
      const cx = FIELD.width - 24 - life * 34 - 12;
      context.save();
      context.translate(cx, 30);
      context.fillStyle = life < state.lives ? PALETTE.diver : '#22384a';
      poly([[10, 0], [-7, -7], [-3, 0], [-7, 7]]);
      context.fill();
      context.restore();
    }
    // Lantern meter, bottom-right.
    const mw = 190;
    const mx = FIELD.width - 24 - mw;
    const my = FIELD.height - 44;
    const full = p.lantern >= LANTERN.max;
    text(full ? 'LANTERN BURST — PRESS Q' : 'LANTERN', mx + mw, my - 22, 15, full ? PALETTE.lantern : PALETTE.muted, 'right', 800);
    context.fillStyle = '#12283a';
    context.fillRect(mx, my, mw, 10);
    context.fillStyle = full ? PALETTE.lantern : '#3fa8c9';
    context.fillRect(mx, my, mw * Math.max(0, p.lantern / LANTERN.max), 10);
    context.strokeStyle = full ? PALETTE.lantern : '#274a6b';
    context.lineWidth = 1.5;
    context.strokeRect(mx, my, mw, 10);
    // Dash readiness, bottom-centre.
    const ready = p.dashCooldown <= 0;
    text(ready ? 'DASH READY — SHIFT / RIGHT CLICK' : `DASH ${p.dashCooldown.toFixed(1)}s`, FIELD.width / 2, FIELD.height - 30, 15, ready ? PALETTE.ok : PALETTE.muted, 'center', 700);
    // The boss's health bar, top-centre under the combo line, so the fight's
    // progress is readable without looking away from the action.
    if (state.boss && state.boss.active) {
      const boss = state.boss;
      const bw = 320;
      const bx = FIELD.width / 2 - bw / 2;
      const by = 112;
      const frantic = bossEnraged(boss);
      text(frantic ? 'LANTERNFISH — ENRAGED' : 'LANTERNFISH', FIELD.width / 2, by, 15, frantic ? '#ff6b7a' : '#ffd166', 'center', 800);
      context.fillStyle = '#1c2f42';
      context.fillRect(bx, by + 20, bw, 8);
      context.fillStyle = frantic ? '#ff6b7a' : '#ffd166';
      context.fillRect(bx, by + 20, bw * Math.max(0, boss.hp / boss.maxHp), 8);
      context.strokeStyle = '#274a6b';
      context.lineWidth = 1.5;
      context.strokeRect(bx, by + 20, bw, 8);
    }
    // Active power-up timers, bottom-left.
    context.textBaseline = 'top';
    let py = FIELD.height - 30;
    if (p.magnetTimer > 0) {
      text(`PEARL MAGNET ${Math.ceil(p.magnetTimer)}s — PEARLS PAY DOUBLE`, 24, py - 26, 17, '#ffd54a', 'left', 700);
      py -= 26;
    }
    if (p.tripleTimer > 0) {
      text(`TRIPLE HARPOON ${Math.ceil(p.tripleTimer)}s`, 24, py - 26, 17, '#8ef2ff', 'left', 700);
      py -= 26;
    }
    if (p.rapidTimer > 0) {
      text(`RAPID FIRE ${Math.ceil(p.rapidTimer)}s`, 24, py - 26, 17, '#ffe066', 'left', 700);
    }
  }

  function drawPanel(title, lines, prompt, accent) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 78, 52, accent || PALETTE.text, 'center', 900);
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + PANEL.top + i * PANEL.line, 21, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 38, 23, '#ffd54a', 'center', 700);
  }

  /** Paint one frame: the water, the effects, then the HUD or a panel. */
  function draw(state, screen, best, time) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    const shake = fx.shakeOffset();
    context.setTransform(view.scale, 0, 0, view.scale, view.x + shake.x * view.scale, view.y + shake.y * view.scale);
    drawBackdrop(state, time || 0);
    if (screen === SCREEN_TITLE) {
      // The title plays over a live demo: the world drifts behind the panel.
      drawPearls(state, time || 0);
      drawSpawnTelegraphs(state, time || 0);
      drawCreatures(state, time || 0);
      drawDiver(state, time || 0);
    } else {
      drawPearls(state, time || 0);
      drawPowerups(state, time || 0);
      drawInk(state);
      drawSpawnTelegraphs(state, time || 0);
      drawCreatures(state, time || 0);
      drawBoss(state, time || 0);
      drawHarpoons(state);
      drawDiver(state, time || 0);
    }
    fx.draw(context);
    // The wave banner, big in the middle of the field, fading out.
    if (state.bannerTimer > 0 && screen !== SCREEN_TITLE) {
      const alpha = Math.min(1, state.bannerTimer / 0.6);
      context.globalAlpha = alpha;
      context.textBaseline = 'alphabetic';
      text(state.banner, FIELD.width / 2, FIELD.height / 2 - 120, 44, '#eef6ff', 'center', 900);
      context.globalAlpha = 1;
    }
    if (screen === SCREEN_TITLE) {
      drawPanel('ABYSSAL DRIFT', [
        'Dive the trench. Shatter the deep-sea hunters. Gather their pearls.',
        'WASD / arrows to swim — mouse to aim — hold click or Space to fire.',
        'Shift or right-click to dash through danger. Graze ink to charge your Lantern.',
        'Plankton drift, Needlefish dash, Squids spit ink, Jellies split, Gulpers weave.',
        'Every 5th wave the Lanternfish hunts — and the Pearl Magnet pulls every pearl to you.',
        `BEST ${best}`,
      ], 'Press Space or click to dive');
      return;
    }
    drawHud(state);
    // One diver left: a thin red frame says so without a word.
    if (screen === SCREEN_PLAY && state.lives === 1) {
      context.strokeStyle = `rgba(255,107,122,${0.25 + 0.2 * Math.sin((time || 0) * 5)})`;
      context.lineWidth = 6;
      context.strokeRect(3, 3, FIELD.width - 6, FIELD.height - 6);
    }
    if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', ['The trench will wait for you.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      drawPanel('GAME OVER', [
        `SCORE ${state.score}`,
        `WAVE ${state.wave}   •   ${state.kills} CREATURES DOWN   •   ${state.pearlsGot} PEARLS GATHERED${state.bossesDown > 0 ? `   •   ${state.bossesDown} LANTERNFISH DOWN` : ''}`,
        state.deathCause ? `Taken down by ${state.deathCause}.` : 'The lamp went out.',
        state.score >= best && state.score > 0 ? 'NEW BEST!' : `BEST ${best}`,
      ], 'Press Space or R to dive again', '#ff6b7a');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
