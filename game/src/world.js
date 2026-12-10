// world.js — the seeded pass: nine connected regions, one quest,
// gear that gates the danger, and the storm that changes the way back.

import { stream } from './rng.js';

export const W = 38;
export const H = 21;

export const REGION_NAMES = [
  'Trailhead', 'Pine Hollow', 'Scree Slope', 'Wind Gap', 'Frozen Tarn',
  'Icefall', 'Dark Gallery', 'Shrine Steps', 'Summit Cairn',
];

// Tiles: # rock, . path, T pine, ~ ice (you slide), % scree (it bites),
// = tarn water, * snowdrift (storm only), > onward, < back, H home.
export const SOLID = new Set(['#', 'T', '=', '*']);

export const QUESTS = {
  relic: {
    title: 'Recover the Sun Relic',
    clue: 'True clue: the relic sleeps in region 9, past the ice gate — crampons first.',
    goal: 'Take the relic (R) in region 9, then walk home to H in region 1.',
  },
  curse: {
    title: 'Break the Pass Curse',
    clue: 'True clue: the curse-knot (K) hangs in region 9; only a ward bell lets you touch it.',
    goal: 'Ring the ward bell at the curse-knot (K) in region 9, then walk home to H.',
  },
  beast: {
    title: 'Drive Out the Beast',
    clue: 'True clue: the beast (B) dens in region 9. It guards when hurt — shove, do not trade blows.',
    goal: 'Slay or drive off the beast (B) in region 9, then walk home to H.',
  },
};

// Gear lies before the danger it answers. That order is the game.
export const GEAR_PLAN = [
  { id: 'crampons', glyph: 'c', name: 'Crampons', region: 1, note: 'walk ice without sliding; pass the ice gate' },
  { id: 'flask', glyph: '!', name: 'Oil Flask', region: 2, note: 'throw: 3 damage in a burst [2]' },
  { id: 'lantern', glyph: 'l', name: 'Lantern', region: 3, note: 'see in the Dark Gallery (region 7)' },
  { id: 'bell', glyph: 'b', name: 'Ward Bell', region: 4, note: 'touch the curse-knot; wraiths keep back' },
  { id: 'flask', glyph: '!', name: 'Oil Flask', region: 5, note: 'throw: 3 damage in a burst [2]' },
  { id: 'rope', glyph: 'o', name: 'Rope Coil', region: 5, note: 'cross the cracked bridge on the way back' },
  { id: 'pitons', glyph: 'p', name: 'Iron Pitons', region: 6, note: 'your strike hits for 3, not 2' },
  { id: 'herb', glyph: '+', name: 'Bitter Herbs', region: 2, note: 'eat: heal 5 [4]' },
  { id: 'herb', glyph: '+', name: 'Bitter Herbs', region: 6, note: 'eat: heal 5 [4]' },
];

const ENEMY_PLAN = [
  [], ['wolf'], ['wolf', 'ram'], ['ram'], ['wolf', 'wolf'],
  ['ram', 'wraith'], ['wraith', 'wolf'], ['wraith', 'ram'], [],
];

function blank(fill) {
  return Array.from({ length: H }, () => Array(W).fill(fill));
}

function carveRegion(rng, index) {
  const grid = blank('#');
  // A winding main path from the west door to the east door, widened
  // into clearings so encounters have room for a real choice.
  let y = rng.int(6, H - 7);
  const path = [];
  for (let x = 1; x < W - 1; x++) {
    path.push([x, y]);
    if (rng.chance(0.35)) y = Math.max(2, Math.min(H - 3, y + rng.int(-2, 2)));
  }
  for (const [x, py] of path) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (Math.abs(dy) === 2 && rng.chance(0.55)) continue;
        const gx = x + dx, gy = py + dy;
        if (gx > 0 && gx < W - 1 && gy > 0 && gy < H - 1) grid[gy][gx] = '.';
      }
    }
  }
  // Side pockets: where gear and trouble wait off the path.
  for (let n = 0; n < 5; n++) {
    const cx = rng.int(4, W - 5), cy = rng.int(3, H - 4);
    for (let dy = -2; dy <= 2; dy++) for (let dx = -3; dx <= 3; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > 4) continue;
      const gx = cx + dx, gy = cy + dy;
      if (gx > 0 && gx < W - 1 && gy > 0 && gy < H - 1 && rng.chance(0.85)) grid[gy][gx] = '.';
    }
  }
  // Region character: what the ground itself does to you.
  const scatter = (glyph, count, onPathOnly = false) => {
    for (let n = 0; n < count; n++) {
      const [x, py] = onPathOnly ? rng.pick(path) : [rng.int(2, W - 3), rng.int(2, H - 3)];
      const gy = onPathOnly ? py + rng.int(-1, 1) : py;
      if (grid[gy] && grid[gy][x] === '.') grid[gy][x] = glyph;
    }
  };
  if (index === 1) scatter('T', 26);
  if (index === 2) scatter('%', 20, true);
  if (index === 3) scatter('%', 8, true);
  if (index === 4) { scatter('~', 34, true); scatter('=', 10); }
  if (index === 5) scatter('~', 42, true);
  if (index === 6) scatter('%', 10, true);
  if (index === 7) scatter('T', 10);
  if (index === 8) scatter('~', 14, true);
  const westY = path[0][1], eastY = path[path.length - 1][1];
  grid[westY][0] = index === 0 ? 'H' : '<';
  grid[eastY][W - 1] = index === 8 ? '#' : '>';
  // The ice gate seals region 6 until crampons bite (checked in main).
  return { grid, path, westY, eastY };
}

function freeSpot(rng, region, taken) {
  for (let tries = 0; tries < 300; tries++) {
    const x = rng.int(3, W - 4), y = rng.int(2, H - 3);
    const key = `${x},${y}`;
    if (region.grid[y][x] === '.' && !taken.has(key)) { taken.add(key); return { x, y }; }
  }
  return { x: 4, y: region.westY };
}

export function buildWorld(seed) {
  const questRng = stream(seed, 'quest');
  const quest = questRng.pick(['relic', 'curse', 'beast']);
  const regions = REGION_NAMES.map((name, i) => {
    const rng = stream(seed, `region-${i}`);
    const carved = carveRegion(rng, i);
    return { index: i, name, ...carved, items: [], enemies: [], storm: [] };
  });
  // Gear, placed off the main path where the seed allows.
  for (const plan of GEAR_PLAN) {
    const region = regions[plan.region];
    const rng = stream(seed, `gear-${plan.id}-${plan.region}`);
    const taken = new Set(region.items.map((it) => `${it.x},${it.y}`));
    region.items.push({ ...plan, ...freeSpot(rng, region, taken) });
  }
  // The quest object waits in region 9, far east.
  const summit = regions[8];
  const goalSpot = { x: W - 4, y: summit.eastY };
  summit.grid[goalSpot.y][goalSpot.x] = '.';
  if (quest === 'relic') summit.items.push({ id: 'relic', glyph: 'R', name: 'Sun Relic', ...goalSpot });
  if (quest === 'curse') summit.items.push({ id: 'knot', glyph: 'K', name: 'Curse-Knot', ...goalSpot });
  // Enemies, plus the beast in its den.
  regions.forEach((region, i) => {
    const rng = stream(seed, `foes-${i}`);
    const taken = new Set(region.items.map((it) => `${it.x},${it.y}`));
    for (const kind of ENEMY_PLAN[i]) region.enemies.push({ kind, ...freeSpot(rng, region, taken) });
  });
  if (quest === 'beast') summit.enemies.push({ kind: 'beast', x: W - 5, y: summit.eastY });
  // The storm's edits are decided now, shown later: drifts that seal
  // side pockets, a cracked bridge in Wind Gap, fresh wolves.
  regions.forEach((region, i) => {
    const rng = stream(seed, `storm-${i}`);
    for (let n = 0; n < 7; n++) {
      const x = rng.int(3, W - 4), y = rng.int(2, H - 3);
      if (region.grid[y][x] === '.') region.storm.push({ x, y, glyph: '*' });
    }
    if (i === 3) {
      const mid = region.path[Math.floor(region.path.length / 2)];
      region.storm.push({ x: mid[0], y: mid[1], glyph: 'x', bridge: true });
    }
  });
  return { seed, quest, regions };
}

// Apply the return-journey changes once the objective is done.
export function raiseStorm(world) {
  for (const region of world.regions) {
    for (const edit of region.storm) {
      if (region.grid[edit.y][edit.x] === '.' || edit.bridge) {
        region.grid[edit.y][edit.x] = edit.glyph;
      }
    }
  }
  const rng = stream(world.seed, 'storm-wolves');
  for (const i of [2, 4, 6]) {
    const region = world.regions[i];
    const taken = new Set(region.enemies.map((e) => `${e.x},${e.y}`));
    region.enemies.push({ kind: 'wolf', ...freeSpot(rng, region, taken), stormWolf: true });
  }
}
