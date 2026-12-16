// render.js — the map reads at a glance: one glyph, one colour,
// one meaning. The panel beside it carries seed, quest, clue, gear
// and the choice the nearest foe is forcing on you.

import { W, H, QUESTS } from './world.js';
import { FOES } from './combat.js';
import { intentAnswers, stormLine, journalLine, forecastLine, chainLine, traitLine, reactionLine, resolveLine, flankLine } from './tactics.js';

const TILE_CLASS = {
  '#': 'rock', '.': 'path', T: 'pine', '~': 'ice', '%': 'scree',
  '=': 'water', '*': 'drift', '>': 'door', '<': 'door', H: 'home', x: 'crack',
};

function esc(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
}

export function drawMap(state) {
  const region = state.world.regions[state.region];
  const dark = state.region === 6 && !state.player.gear.has('lantern');
  const foeAt = new Map(region.enemies.filter((e) => e.hp > 0).map((e) => [`${e.x},${e.y}`, e]));
  const itemAt = new Map(region.items.map((it) => [`${it.x},${it.y}`, it]));
  let html = '';
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const key = `${x},${y}`;
      const dist = Math.max(Math.abs(x - state.player.x), Math.abs(y - state.player.y));
      if (dark && dist > 2) { html += '<span class="dark"> </span>'; continue; }
      if (x === state.player.x && y === state.player.y) {
        html += '<span class="you">@</span>';
      } else if (foeAt.has(key)) {
        const foe = foeAt.get(key);
        const cls = foe.intent && foe.intent.kind === 'windup' ? 'foe windup' : 'foe';
        html += `<span class="${cls}">${FOES[foe.kind].glyph}</span>`;
      } else if (itemAt.has(key)) {
        const item = itemAt.get(key);
        const cls = item.id === 'relic' || item.id === 'knot' ? 'goal' : 'gear';
        html += `<span class="${cls}">${item.glyph}</span>`;
      } else {
        const tile = region.grid[y][x];
        html += `<span class="${TILE_CLASS[tile] || 'path'}">${esc(tile)}</span>`;
      }
    }
    html += '\n';
  }
  return html;
}

function hearts(hp, max) {
  return '█'.repeat(Math.max(0, hp)) + '░'.repeat(Math.max(0, max - hp));
}

export function drawPanel(state) {
  const region = state.world.regions[state.region];
  const quest = QUESTS[state.world.quest];
  const p = state.player;
  const gearNames = [...p.gear].map((id) => state.gearNames[id] || id);
  const nearest = region.enemies
    .filter((e) => e.hp > 0)
    .sort((a, b) => (Math.abs(a.x - p.x) + Math.abs(a.y - p.y)) - (Math.abs(b.x - p.x) + Math.abs(b.y - p.y)))[0];
  const playerTile = region.grid[p.y][p.x];
  const answers = nearest
    ? intentAnswers(nearest.intent ? nearest.intent.kind : 'stalk', playerTile, p.gear, p.flasks)
        .map((line) => esc(line)).join('<br>')
    : '';
  const encounter = nearest
    ? `<div class="encounter"><b>ENCOUNTER — ${FOES[nearest.kind].name}</b> (hp ${nearest.hp})<br>` +
      `Next: <b>${esc(nearest.intent ? nearest.intent.label : 'stalks toward you')}</b><br>` +
      `${answers}<br>` +
      `${esc(forecastLine(nearest.intent ? nearest.intent.kind : 'stalk'))}<br>` +
      `${esc(chainLine(p, nearest))}<br>` +
      `${esc(traitLine(nearest.kind))}${nearest.opening ? ' · <b>OPENING: strike +2 now</b>' : ''}<br>` +
      `${esc(reactionLine(region.grid[nearest.y][nearest.x]))}<br>` +
      `${esc(resolveLine(p))}<br>` +
      `${esc(flankLine(region.enemies, p))}<br>` +
      `Your move: bump = strike · [1] shove · [2] flask (${p.flasks}) · [3] brace · step away</div>`
    : '<div class="encounter calm">No foe near. The pass is quiet — for now.</div>';
  const storm = `<div class="storm">${esc(stormLine(state.turn, state.storm, state.objectiveDone))}</div>`;
  const journal = `<div class="quest">${esc(journalLine(quest.title, quest.clue, state.region, state.objectiveDone))}</div>`;
  return `
    <div class="seed">Seed <b>${state.world.seed}</b> · Region <b>${state.region + 1} / 9</b> — ${region.name}</div>
    <div class="quest">Quest: <b>${quest.title}</b><br><span class="clue">${quest.clue}</span></div>
    ${storm}
    ${journal}
    <div class="hp">HP <span class="hearts">${hearts(p.hp, p.maxHp)}</span> ${p.hp}/${p.maxHp}` +
    `${p.focus ? ' · <b>focused +1</b>' : ''}${p.bracing ? ' · <b>bracing</b>' : ''}</div>
    <div class="gear">Gear: <b>${gearNames.length ? gearNames.join(' · ') : 'none yet — find some'}</b><br>` +
    `Flasks ${p.flasks} · Herbs ${p.herbs} [4] eat · Turn ${state.turn}</div>
    ${encounter}
    <div class="log">${state.log.slice(-5).map((line) => `<div>${esc(line)}</div>`).join('')}</div>`;
}

export function drawOutcome(state) {
  const won = state.outcome === 'won';
  const quest = QUESTS[state.world.quest];
  return `<div class="outcome ${won ? 'won' : 'dead'}">
    <h2>${won ? 'THE MOUNTAIN LETS YOU GO' : 'THE MOUNTAIN KEEPS YOU'}</h2>
    <p>${won
      ? `${quest.title} — done, and home again through the changed pass.`
      : `Death ends the run in region ${state.region + 1} (${state.world.regions[state.region].name}). ${quest.title} — unfinished.`}</p>
    <p>Seed ${state.world.seed} · ${state.turn} turns · ${state.kills} foes felled · ` +
    `gear carried: ${[...state.player.gear].join(', ') || 'none'}</p>
    <p class="again">Press <b>R</b> to climb the same seed again, <b>N</b> for a new mountain.</p>
  </div>`;
}
