// ABYSSAL DRIFT — every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the painter scales it to
// the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const DIVER = {
  radius: 14,
  accel: 2600,
  maxSpeed: 340,
  damping: 6.5,
  fireInterval: 0.16,
  harpoonSpeed: 720,
  invulnerable: 2.0,
  /** Dash: a burst of speed with a short window of invulnerability. */
  dashSpeed: 920,
  dashTime: 0.18,
  dashCooldown: 2.2,
};

/** How many divers (lives) a run starts with. */
export const LIVES = 3;

/** Combo: each kill inside the window raises the multiplier by one step. */
export const COMBO = {
  window: 2.5,
  max: 8,
  pearlPoints: 5,
  pearlLife: 5,
};

/** The Lantern meter: kills and grazes charge it; a full meter is a Burst. */
export const LANTERN = {
  max: 100,
  perKill: 6,
  perGraze: 8,
  perPearl: 2,
  burstRadius: 340,
  burstDamage: 2,
};

export const HARPOON = { radius: 4, life: 1.6 };

/** Enemy kinds: hp, speed, score, radius, how many pearls they drop. */
export const ENEMY = {
  plankton: { hp: 1, speed: 70, score: 10, radius: 14, pearls: 1, color: '#6ff2c4' },
  needle: { hp: 1, speed: 150, dashSpeed: 470, score: 25, radius: 12, pearls: 2, color: '#ffb454' },
  squid: { hp: 2, speed: 55, score: 40, radius: 16, pearls: 2, color: '#c99aff' },
  jelly: { hp: 3, speed: 42, score: 50, radius: 26, pearls: 3, color: '#5fd4ff' },
  gulper: { hp: 1, speed: 195, score: 30, radius: 13, pearls: 2, color: '#ff6b9d' },
  lanternfish: { hp: 26, speed: 95, score: 500, radius: 46, pearls: 12, color: '#ffd166' },
};

/** The Lanternfish boss: one per 5th wave. It orbits the diver, telegraphs,
 * then charges; below half health it goes frantic and calls minions faster. */
export const BOSS = {
  hp: 26,
  hpPerBossWave: 6,
  radius: 46,
  score: 500,
  pearls: 12,
  orbitRadius: 250,
  orbitSpeed: 0.85,
  orbitSeconds: 3.2,
  telegraphSeconds: 0.65,
  chargeSpeed: 620,
  chargeSeconds: 0.75,
  recoverSeconds: 0.9,
  enterSeconds: 1.4,
  minionEvery: 3.6,
  minionFirst: 1.8,
  minionEveryEnraged: 2.2,
  maxMinions: 6,
  everyWave: 5,
};

/** The Pearl Magnet power-up: pearls fly to the diver from far away, and
 * every pearl gathered while it lasts pays double. */
export const MAGNET = {
  seconds: 10,
  radius: 420,
  pull: 1500,
  pointsMultiplier: 2,
};

/** Ink orbs the squids spit. A near miss is a graze: it charges the Lantern. */
export const INK = { radius: 7, speed: 170, life: 6, grazeRadius: 54, grazePoints: 10 };

/** A wave's spawn budget grows with its number; every 4th wave is a Riptide. */
export const WAVE = {
  baseBudget: 8,
  budgetPerWave: 4,
  spawnInterval: 0.6,
  minSpawnInterval: 0.3,
  clearBonus: 50,
  breather: 3.0,
  riptideEvery: 4,
  /** How hard the Riptide current pushes everything in the water. */
  currentPush: 110,
};

/** Power-ups: drop chance per kill, and how long each lasts. */
export const POWERUP = {
  dropChance: 0.09,
  tripleSeconds: 12,
  rapidSeconds: 8,
  magnetSeconds: 10,
  radius: 13,
};

export const POOL = { harpoons: 96, enemies: 48, pearls: 96, ink: 48, powerups: 8 };

export const PALETTE = {
  backdrop: '#04101e',
  deepA: '#0a2438',
  deepB: '#120a33',
  deepC: '#062a2a',
  ray: 'rgba(120, 220, 255, 0.05)',
  grid: '#0e1e30',
  diver: '#8ef2ff',
  diverCore: '#eafcff',
  harpoon: '#ffe066',
  pearl: '#ffd54a',
  pearlCore: '#fff8d6',
  panel: '#081426',
  panelEdge: '#274a6b',
  text: '#eef6ff',
  muted: '#8fa8c2',
  danger: '#ff6b7a',
  ok: '#6ff2c4',
  combo: '#ffb454',
  lantern: '#ffe066',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'abyssal-drift.best';
