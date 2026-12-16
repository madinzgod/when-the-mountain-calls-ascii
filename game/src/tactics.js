// tactics.js — v2 tactical layer: stance, gear synergy, storm clock.
// Every ordinary turn now reads as a position puzzle: the tile you
// stand on changes strike/shove/incoming numbers, gear pairs unlock
// named answers, and the panel prints the two answers that beat the
// foe's telegraphed intent plus a storm countdown you can plan by.

export const STANCES = {
  scree: { name: 'LOOSE SCREE', strike: 0, taken: 1, line: 'SCREE: shove [1] here tumbles foes (+2, stun); you take +1' },
  ice: { name: 'BLACK ICE', strike: 1, taken: 1, line: 'ICE: +1 strike sliding in, but +1 taken; crampons cancel taken' },
  drift: { name: 'STORM DRIFT', strike: 0, taken: -1, line: 'DRIFT: soft cover, -1 taken; shove buries a foe (+2)' },
  shore: { name: 'TARN SHORE', strike: 0, taken: 0, line: 'SHORE: shove [1] into the tarn soaks + stuns' },
  open: { name: 'OPEN PATH', strike: 0, taken: 0, line: 'OPEN: no edge — move to scree/ice/drift for one' },
};

export function stanceOf(tile) {
  if (tile === '%') return 'scree';
  if (tile === '~') return 'ice';
  if (tile === '*') return 'drift';
  if (tile === '=') return 'shore';
  return 'open';
}

export const SYNERGIES = [
  ['crampons', 'rope', 'Anchor line: ice never slides you, shove +1'],
  ['lantern', 'bell', 'Bell-light: wraiths deal -1, curse-knot glows early'],
  ['rope', 'flask-carrier', 'Sling flask: flask +1 damage from range'],
  ['pitons', 'crampons', 'Full kit: +1 strike on ice and scree'],
];

export function synergyLines(gear, flasks) {
  const has = (id) => id === 'flask-carrier' ? flasks > 0 : gear.has(id);
  return SYNERGIES.filter(([a, b]) => has(a) && has(b)).map((s) => s[2]);
}

export function stanceStrikeBonus(tile, gear) {
  const s = stanceOf(tile);
  let bonus = STANCES[s].strike;
  if ((s === 'ice' || s === 'scree') && gear.has('pitons') && gear.has('crampons')) bonus += 1;
  return bonus;
}

export function stanceTakenDelta(tile, gear) {
  const s = stanceOf(tile);
  if (s === 'ice' && gear.has('crampons')) return 0;
  return STANCES[s].taken;
}

const ANSWERS = {
  windup: 'Answer: brace [3] halves it, or step off its line — heavy whiffs',
  heavy: 'Answer: shove [1] now, brace [3], or step away this turn',
  guard: 'Answer: shove [1] onto scree/ice/drift, or flask [2] past guard',
  lunge: 'Answer: sidestep — it overshoots; or brace [3] and strike back',
  stalk: 'Answer: strike first, or take scree/ice/drift stance and wait',
  stunned: 'Answer: free strike — it loses this turn',
};

export function intentAnswers(intentKind, playerTile, gear, flasks) {
  const stance = STANCES[stanceOf(playerTile)];
  const lines = [ANSWERS[intentKind] || ANSWERS.stalk, `Stance ${stance.name}: ${stance.line}`];
  const syn = synergyLines(gear, flasks);
  if (syn.length) lines.push(`Gear synergy: ${syn.join('; ')}`);
  return lines;
}

// Storm clock the player can read: objective triggers it early, but
// dawdling past turn 200 brings wind, past 260 the storm itself.
export function stormLine(turn, storm, objectiveDone) {
  if (storm) return '⚠ STORM: drifts block shortcuts, bridge cracked (x), wolves return. Get home west.';
  if (turn >= 200) return `Wind rising — storm in ${260 - turn} turns even without the quest. Hurry.`;
  if (turn >= 120) return `Calm thinning: wind at turn 200 (${200 - turn} left), storm at 260. Gear detours cost time.`;
  return `Calm for ${120 - turn} turns. Cross while it lasts${objectiveDone ? '' : '; finishing the quest wakes the storm'}.`;
}

// Shoving FROM good ground hits harder: scree footing, anchored
// rope+crampons, or a drift at your back all add real damage.
export function shoveBonus(playerTile, gear) {
  let bonus = stanceOf(playerTile) === 'scree' ? 1 : 0;
  if (gear.has('crampons') && gear.has('rope')) bonus += 1;
  return bonus;
}

export function journalLine(questTitle, clue, region, objectiveDone) {
  return `Journal: ${questTitle} — clue (true): ${clue} Regions ${region + 1}/9${objectiveDone ? ' · objective DONE, return west to H' : ''}.`;
}
