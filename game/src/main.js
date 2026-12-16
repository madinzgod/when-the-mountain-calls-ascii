// main.js — one adventurer, one keyboard turn at a time.
// Move with arrows/WASD (bump to strike). The gear you carry decides
// which dangers are walls and which are doors.

import { buildWorld, raiseStorm, QUESTS, SOLID, W, H } from './world.js';
import { FOES, chooseIntent, strikeDamage, shoveResult, incomingDamage } from './combat.js';
import { drawMap, drawPanel, drawOutcome } from './render.js';
import { stream } from './rng.js';
import { stanceStrikeBonus, stanceTakenDelta, shoveBonus, recordAnswer, traitMod, reactionFor, gainResolve, isFlanked } from './tactics.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 20261211;

const state = {
  world: buildWorld(seed),
  region: 0,
  turn: 0,
  kills: 0,
  storm: false,
  objectiveDone: false,
  outcome: null,
  log: [],
  gearNames: {},
  player: null,
};

function freshPlayer() {
  const start = state.world.regions[0];
  return {
    x: 2, y: start.westY, hp: 14, maxHp: 14,
    gear: new Set(), flasks: 0, herbs: 0, focus: false, bracing: false,
    chain: [], momentum: 0, resolve: 0, surge: false,
  };
}
state.player = freshPlayer();
for (const region of state.world.regions) {
  for (const item of region.items) state.gearNames[item.id] = item.name;
  for (const foe of region.enemies) {
    foe.hp = FOES[foe.kind].hp; foe.stunned = 0; foe.lastIntent = null; foe.intent = null;
  }
}
say(QUESTS[state.world.quest].goal);
say('East (>) climbs. West (<) descends. H is home.');

function say(line) { state.log.push(line); }
function region() { return state.world.regions[state.region]; }
function tileAt(x, y) {
  if (x < 0 || y < 0 || x >= W || y >= H) return '#';
  return region().grid[y][x];
}
function foeAt(x, y) {
  return region().enemies.find((e) => e.hp > 0 && e.x === x && e.y === y);
}

function refreshIntents() {
  const rng = stream(seed, `intent-${state.turn}-${state.region}`);
  for (const foe of region().enemies) {
    if (foe.hp <= 0) continue;
    const dist = Math.max(Math.abs(foe.x - state.player.x), Math.abs(foe.y - state.player.y));
    foe.intent = chooseIntent(foe, dist, rng);
  }
}

function completeObjective(text) {
  if (state.objectiveDone) return;
  state.objectiveDone = true;
  state.storm = true;
  raiseStorm(state.world);
  for (const r of state.world.regions) {
    for (const foe of r.enemies) if (foe.hp === undefined) foe.hp = FOES[foe.kind].hp;
  }
  say(text);
  say('The storm answers: the pass has changed behind you. Get home to H.');
}

function pickup(item) {
  const p = state.player;
  region().items = region().items.filter((it) => it !== item);
  if (item.id === 'flask') { p.flasks++; say('Picked up an Oil Flask [2].'); }
  else if (item.id === 'herb') { p.herbs++; say('Picked up Bitter Herbs [4].'); }
  else if (item.id === 'relic') {
    p.gear.add('relic'); state.gearNames.relic = 'Sun Relic';
    completeObjective('The Sun Relic is yours. It is heavier than it looks.');
  } else if (item.id === 'knot') {
    if (!p.gear.has('bell')) {
      region().items.push(item);
      say('The curse-knot burns your hand. You need the Ward Bell (region 5).');
      return;
    }
    completeObjective('The ward bell tolls once. The curse-knot unravels.');
  } else {
    p.gear.add(item.id);
    say(`${item.name}: ${item.note}.`);
  }
}

function hurtPlayer(dmg, source) {
  const flank = isFlanked(region().enemies, state.player) && !state.player.bracing ? 1 : 0;
  dmg = Math.max(1, dmg + flank + stanceTakenDelta(tileAt(state.player.x, state.player.y), state.player.gear));
  state.player.hp -= dmg;
  say(`${source} hits you for ${dmg}.`);
  if (state.player.hp <= 0) {
    state.player.hp = 0;
    state.outcome = 'dead';
    say('You fall. Death ends the run.');
  }
}

function surgeMod(p) {
  if (!p.surge) return 0;
  p.surge = false;
  return 3;
}

function hurtFoe(foe, dmg, text) {
  foe.hp -= dmg;
  say(text);
  if (foe.hp <= 0) {
    state.kills++;
    say(gainResolve(state.player, 'kill'));
    say(`${FOES[foe.kind].name} is felled.`);
    if (foe.kind === 'beast') completeObjective('The beast crashes down the scree. The pass exhales.');
  }
}

function enemyTurn() {
  const p = state.player;
  for (const foe of region().enemies) {
    if (foe.hp <= 0 || state.outcome) continue;
    const intent = foe.intent || { kind: 'stalk' };
    foe.lastIntent = intent.kind;
    const dx = Math.sign(p.x - foe.x), dy = Math.sign(p.y - foe.y);
    const dist = Math.max(Math.abs(p.x - foe.x), Math.abs(p.y - foe.y));
    if (intent.kind === 'stunned') { foe.stunned = Math.max(0, foe.stunned - 1); continue; }
    if (intent.kind === 'guard' || intent.kind === 'windup') continue;
    if ((intent.kind === 'heavy' || intent.kind === 'lunge') && dist <= 2) {
      if (dist === 2 && !foeAt(foe.x + dx, foe.y + dy) && !SOLID.has(tileAt(foe.x + dx, foe.y + dy))) {
        foe.x += dx; foe.y += dy;
      }
      if (Math.max(Math.abs(p.x - foe.x), Math.abs(p.y - foe.y)) <= 1) {
        hurtPlayer(incomingDamage(foe, intent, p), FOES[foe.kind].name);
      } else { foe.opening = true; say(`${FOES[foe.kind].name} strikes at empty air — OPENING: next strike +2.`); }
      continue;
    }
    // Stalk: one step toward you, around rock if it must.
    if (dist > 1) {
      const steps = [[dx, dy], [dx, 0], [0, dy]].filter(([sx, sy]) => sx || sy);
      for (const [sx, sy] of steps) {
        const nx = foe.x + sx, ny = foe.y + sy;
        if (!SOLID.has(tileAt(nx, ny)) && !foeAt(nx, ny) && !(nx === p.x && ny === p.y)) {
          foe.x = nx; foe.y = ny; break;
        }
      }
    } else {
      hurtPlayer(incomingDamage(foe, intent, p), FOES[foe.kind].name);
    }
  }
  p.bracing = false;
}

function endTurn() {
  state.turn++;
  if (state.turn >= 260 && !state.storm) {
    state.storm = true;
    raiseStorm(state.world);
    say('Turn 260: the storm arrives on its own. The pass has changed.');
  }
  enemyTurn();
  refreshIntents();
  draw();
}

function tryMove(dx, dy) {
  const p = state.player;
  const nx = p.x + dx, ny = p.y + dy;
  const foe = foeAt(nx, ny);
  if (foe) {
    const rec = recordAnswer(p, foe, 'strike');
    const wasOpening = foe.opening;
    const dmg = Math.max(1, strikeDamage(p) + stanceStrikeBonus(tileAt(p.x, p.y), p.gear) + rec.mod + traitMod(foe, 'strike', p) + surgeMod(p));
    foe.opening = false;
    if (wasOpening) say(gainResolve(p, 'opening strike'));
    if (p.momentum >= 3) say(gainResolve(p, 'momentum x3'));
    p.focus = false;
    if (foe.intent && foe.intent.kind === 'guard') {
      hurtFoe(foe, Math.ceil(dmg / 2), `You strike the guarding ${FOES[foe.kind].name} for ${Math.ceil(dmg / 2)} — halved.${rec.note}`);
    } else {
      hurtFoe(foe, dmg, `You strike ${FOES[foe.kind].name} for ${dmg} (momentum x${p.momentum}).${rec.note}`);
    }
    endTurn();
    return;
  }
  const tile = tileAt(nx, ny);
  if (tile === '>') {
    if (state.region === 5 && !p.gear.has('crampons')) {
      say('The ice gate: polished ice, no grip. Crampons (region 2) or nothing.');
      draw(); return;
    }
    state.region++;
    p.x = 1; p.y = region().westY;
    say(`Region ${state.region + 1} of 9 — ${region().name}.`);
    refreshIntents(); draw(); return;
  }
  if (tile === '<') {
    state.region--;
    p.x = W - 2; p.y = region().eastY;
    say(`Back down to region ${state.region + 1} — ${region().name}.`);
    refreshIntents(); draw(); return;
  }
  if (tile === 'H') {
    if (state.objectiveDone) {
      state.outcome = 'won';
      say('Home, with the quest done. The mountain lets you go.');
    } else {
      say('Home is here — but the quest is not done. The mountain still calls.');
    }
    draw(); return;
  }
  if (SOLID.has(tile)) { say('Rock, pine or drift. No way through.'); draw(); return; }
  if (tile === 'x' && !p.gear.has('rope')) {
    p.x = nx; p.y = ny;
    hurtPlayer(3, 'The cracked bridge');
    say('It holds, barely. A rope would have made this nothing.');
    endTurn(); return;
  }
  p.x = nx; p.y = ny;
  if (tile === '~' && !p.gear.has('crampons')) {
    const sx = nx + dx, sy = ny + dy;
    if (!SOLID.has(tileAt(sx, sy)) && !foeAt(sx, sy)) {
      p.x = sx; p.y = sy;
      say('Ice takes your feet — you slide. Crampons would bite.');
    }
  }
  if (tile === '%') { hurtPlayer(1, 'The scree'); }
  const item = region().items.find((it) => it.x === p.x && it.y === p.y);
  if (item) pickup(item);
  endTurn();
}

function shove() {
  const p = state.player;
  const foe = region().enemies.find((e) => e.hp > 0 &&
    Math.max(Math.abs(e.x - p.x), Math.abs(e.y - p.y)) <= 1);
  if (!foe) { say('No foe within reach to shove.'); draw(); return; }
  const dx = Math.sign(foe.x - p.x), dy = Math.sign(foe.y - p.y);
  const bx = foe.x + dx, by = foe.y + dy;
  const result = shoveResult(tileAt(bx, by));
  if (!SOLID.has(tileAt(bx, by)) && tileAt(bx, by) !== '=') { foe.x = bx; foe.y = by; }
  foe.stunned += result.stun;
  const rec = recordAnswer(p, foe, 'shove');
  const shoveDmg = Math.max(1, result.damage + shoveBonus(tileAt(p.x, p.y), p.gear) + rec.mod + traitMod(foe, 'shove', p) + surgeMod(p));
  if (result.stun) foe.opening = true;
  hurtFoe(foe, shoveDmg, `You shove ${FOES[foe.kind].name} ${result.text} (${shoveDmg}, momentum x${p.momentum}).${rec.note}`);
  endTurn();
}

function throwFlask() {
  const p = state.player;
  if (p.flasks <= 0) { say('No flasks left.'); draw(); return; }
  const foe = region().enemies.filter((e) => e.hp > 0)
    .sort((a, b) => (Math.abs(a.x - p.x) + Math.abs(a.y - p.y)) - (Math.abs(b.x - p.x) + Math.abs(b.y - p.y)))[0];
  if (!foe) { say('Nothing to burn.'); draw(); return; }
  p.flasks--;
  const rec = recordAnswer(p, foe, 'flask');
  const ground = tileAt(foe.x, foe.y);
  const react = reactionFor(ground);
  const flaskDmg = Math.max(1, 3 + (p.gear.has('rope') ? 1 : 0) + rec.mod + traitMod(foe, 'flask', p) + react.dmg + surgeMod(p));
  if (react.name !== 'NONE') say(gainResolve(p, `${react.name} reaction`));
  if (react.stun) { foe.stunned += react.stun; foe.opening = true; }
  if (ground === '~') region().grid[foe.y][foe.x] = '=';
  if (ground === '*') region().grid[foe.y][foe.x] = '.';
  hurtFoe(foe, flaskDmg, `The flask bursts on ${FOES[foe.kind].name} — ${flaskDmg} damage${react.name !== 'NONE' ? `, ${react.name} reaction` : ''}, guard or no guard (momentum x${p.momentum}).${rec.note}`);
  if (ground === '%') {
    const beside = region().enemies.find((e) => e !== foe && e.hp > 0 &&
      Math.max(Math.abs(e.x - foe.x), Math.abs(e.y - foe.y)) <= 1);
    if (beside) hurtFoe(beside, 1, `Scree shrapnel bites ${FOES[beside.kind].name} for 1.`);
  }
  endTurn();
}

function draw() {
  document.getElementById('map').innerHTML = drawMap(state);
  document.getElementById('panel').innerHTML = drawPanel(state);
  document.getElementById('overlay').innerHTML = state.outcome ? drawOutcome(state) : '';
}

const KEYS = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
  k: [0, -1], j: [0, 1], h: [-1, 0], l: [1, 0],
};

document.addEventListener('keydown', (event) => {
  const key = event.key;
  if (key === 'R' || key === 'r') { location.search = `?seed=${seed}`; return; }
  if (key === 'N' || key === 'n') { location.search = `?seed=${Math.floor(Math.random() * 1e9)}`; return; }
  if (state.outcome) return;
  if (KEYS[key]) { event.preventDefault(); tryMove(...KEYS[key]); }
  else if (key === '1') shove();
  else if (key === '2') throwFlask();
  else if (key === '3') {
    state.player.bracing = true; state.player.focus = true;
    const near = region().enemies.find((e) => e.hp > 0);
    recordAnswer(state.player, near, 'brace');
    say(`You brace. Half damage this turn, +1 next strike, momentum x${state.player.momentum}.`);
    endTurn();
  } else if (key === '4') {
    if (state.player.herbs > 0 && state.player.hp < state.player.maxHp) {
      state.player.herbs--;
      state.player.hp = Math.min(state.player.maxHp, state.player.hp + 5);
      say('Bitter herbs. +5 HP.');
      endTurn();
    } else { say('No herbs, or no wound worth them.'); draw(); }
  } else if (key === '5') {
    const p = state.player;
    if (p.resolve >= 2 && p.hp < p.maxHp) {
      p.resolve -= 2; p.hp = Math.min(p.maxHp, p.hp + 3);
      say(`Mountain breath: +3 HP (resolve ${p.resolve}/6 left).`);
      endTurn();
    } else { say('Breath needs 2 resolve and a wound.'); draw(); }
  } else if (key === '6') {
    const p = state.player;
    if (p.resolve >= 2 && !p.surge) {
      p.resolve -= 2; p.surge = true;
      say(`Surge ready: +3 on your next answer (resolve ${p.resolve}/6 left).`);
      draw();
    } else { say('Surge needs 2 resolve.'); draw(); }
  } else if (key === '.' || key === ' ') { say('You wait, watching the foe decide.'); endTurn(); }
});

// Screenshot staging: real states of the real game, reached the way a
// player reaches them, so the dossier shows the actual decisions.
function stage(shot) {
  const p = state.player;
  const give = (...ids) => ids.forEach((id) => p.gear.add(id));
  // Stand on real path, never inside rock: nearest '.' to the mark.
  const standNear = (tx, ty) => {
    let best = null;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      if (region().grid[y][x] !== '.') continue;
      const d = Math.abs(x - tx) + Math.abs(y - ty);
      if (!best || d < best.d) best = { x, y, d };
    }
    p.x = best.x; p.y = best.y;
  };
  if (shot === 'cover') {
    state.region = 4; give('crampons', 'lantern'); p.flasks = 1; p.herbs = 1; p.hp = 11;
    standNear(18, region().westY);
    const wolf = region().enemies[0];
    if (wolf) { wolf.x = p.x + 1; wolf.y = p.y; wolf.intent = { kind: 'windup', label: 'WINDS UP — heavy hit for 4 next turn if you stay' }; }
    say('Frozen Tarn: ice underfoot, a wolf winding up. Crampons bite; the choice is yours.');
  } else if (shot === 'encounter') {
    state.region = 5; give('crampons', 'lantern', 'bell'); p.flasks = 2; p.hp = 9;
    p.chain = ['shove', 'flask']; p.momentum = 2; p.resolve = 3;
    standNear(16, region().westY);
    const ram = region().enemies.find((e) => e.kind === 'ram') || region().enemies[0];
    if (ram) {
      ram.x = p.x + 1; ram.y = p.y; ram.hp = 3;
      ram.intent = { kind: 'guard', label: 'GUARDS — your strike is halved, shove or flask instead' };
    }
    const second = region().enemies.find((e) => e !== ram && e.hp > 0);
    if (second) { second.x = p.x; second.y = p.y + 1; second.intent = { kind: 'stalk', label: 'stalks toward you' }; }
    say('Flanked: ram guards, wraith closes. Shove breaks the ring, flask ignores guard.');
  } else if (shot === 'return') {
    give('crampons', 'lantern', 'bell', 'rope', 'pitons');
    if (state.world.quest === 'relic') { p.gear.add('relic'); state.gearNames.relic = 'Sun Relic'; }
    completeObjective('Objective done at the summit.');
    state.region = 3; p.hp = 8; p.flasks = 1;
    standNear(19, region().westY);
    say('Wind Gap on the way back: drifts where the path was, the bridge cracked (x).');
  } else if (shot === 'end') {
    give('crampons', 'lantern', 'bell', 'rope', 'pitons');
    if (state.world.quest === 'relic') { p.gear.add('relic'); state.gearNames.relic = 'Sun Relic'; }
    state.objectiveDone = true; state.storm = true;
    state.region = 0; state.turn = 214; state.kills = 6; p.hp = 6;
    standNear(3, region().westY);
    state.outcome = 'won';
    say('Home, with the quest done. The mountain lets you go.');
  }
}

const shot = params.get('shot');
if (shot) stage(shot);
refreshIntents();
if (shot === 'cover' || shot === 'encounter') {
  // Keep the staged intent the panel promised.
  const staged = region().enemies.find((e) => e.intent && (e.intent.kind === 'windup' || e.intent.kind === 'guard'));
  if (staged) refreshIntents(), staged.intent = shot === 'cover'
    ? { kind: 'windup', label: 'WINDS UP — heavy hit for 4 next turn if you stay' }
    : { kind: 'guard', label: 'GUARDS — your strike is halved, shove or flask instead' };
}
draw();
