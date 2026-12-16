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
  return `Calm ${120 - turn} turns${objectiveDone ? '' : ' — quest wakes the storm'}.`;
}

// Shoving FROM good ground hits harder: scree footing, anchored
// rope+crampons, or a drift at your back all add real damage.
export function shoveBonus(playerTile, gear) {
  let bonus = stanceOf(playerTile) === 'scree' ? 1 : 0;
  if (gear.has('crampons') && gear.has('rope')) bonus += 1;
  return bonus;
}

export function journalLine(questTitle, clue, region, objectiveDone) {
  return `Journal: ${region + 1}/9 · clue true${objectiveDone ? ' · DONE, go west to H' : ' · objective east'}.`;
}

// --- v3: momentum chain, foe memory, two-turn forecast -------------
// An ordinary encounter is now a sequence puzzle, not one answer:
// varying your answer builds momentum (+damage), repeating one lets
// that foe adapt to it (-1), and the panel forecasts the intent
// after next so a shove now can be chosen for the heavy turn after.

export const ANSWER_NAMES = { strike: 'strike', shove: 'shove [1]', flask: 'flask [2]', brace: 'brace [3]' };

export function momentumBonus(player) {
  const m = player.momentum || 0;
  return m >= 3 ? 2 : m >= 2 ? 1 : 0;
}

// Record one answer against one foe. Returns the damage modifier
// for THIS answer: momentum bonus, minus adaptation if the foe has
// already learned this exact answer from a repeat.
export function recordAnswer(player, foe, kind) {
  const chain = player.chain || (player.chain = []);
  const last = chain[chain.length - 1];
  let note = '';
  if (last && last !== kind) {
    player.momentum = Math.min(3, (player.momentum || 0) + 1);
  } else if (last === kind) {
    player.momentum = 0;
    if (foe) { foe.adapted = kind; note = ` It has learned your ${ANSWER_NAMES[kind]} (-1).`; }
  } else {
    player.momentum = Math.max(1, player.momentum || 0);
  }
  chain.push(kind);
  if (chain.length > 4) chain.shift();
  const adapted = foe && foe.adapted === kind && last === kind ? 1 : 0;
  return { mod: momentumBonus(player) - adapted, note };
}

const FORECAST = {
  guard: ['HEAVY', 'shove/flask now also spends its heavy turn stunned or burning'],
  windup: ['HEAVY', 'brace or step off now; next turn it is spent and open'],
  heavy: ['STALK', 'survive this, then strike while it recovers its footing'],
  lunge: ['GUARD', 'sidestep the lunge, then shove the guard it falls into'],
  stalk: ['WINDUP or LUNGE', 'take stance ground now, before it commits'],
  stunned: ['STALK', 'free hit now; plan stance for when it stands'],
};

export function forecastLine(intentKind) {
  const f = FORECAST[intentKind] || FORECAST.stalk;
  return `Forecast: after this, ${f[0]} — ${f[1]}.`;
}

// --- v4: foe traits, weak points, openings ------------------------
// Each foe kind now bends the answer table differently, so the best
// answer depends on WHO is in front of you, not only its intent:
// stone hide shrugs off strikes, pack nerve breaks under momentum,
// a wraith fears bell-light, and the beast enrages in phases.
export const TRAITS = {
  wolf: { name: 'Pack nerve', weak: 'shove', line: 'Trait PACK NERVE: momentum x2+ cows it (bite -1); weak to shove [1] (+1)' },
  ram: { name: 'Stone hide', weak: 'flask', line: 'Trait STONE HIDE: strike -1, shove/flask full; weak to flask [2] (+1)' },
  wraith: { name: 'Bell-shy', weak: 'brace', line: 'Trait BELL-SHY: lantern+bell bite -1 more; weak to brace [3] then strike (+1)' },
  beast: { name: 'Phase rage', weak: 'shove', line: 'Trait PHASE RAGE: under half hp bite +1, intent speeds; weak to shove [1] (+1)' },
};

export function traitLine(foeKind) {
  return (TRAITS[foeKind] || TRAITS.wolf).line;
}

// Damage modifier from trait + opening for one answer kind.
export function traitMod(foe, kind, player) {
  if (!foe) return 0;
  let mod = 0;
  if (foe.kind === 'ram' && kind === 'strike') mod -= 1;
  if ((TRAITS[foe.kind] || {}).weak === kind) mod += 1;
  if (foe.opening && kind === 'strike') mod += 2;
  return mod;
}

// --- v5: ground reactions ------------------------------------------
// A flask is no longer flat damage: the ground under the foe reacts.
// Melt ice, boil a tarn, steam a drift blind, shatter scree into
// shrapnel that also bites the foe beside it. Luring a foe onto the
// right tile before spending the flask is the decision.
export const REACTIONS = {
  '~': { name: 'MELT', dmg: 1, stun: 1, line: 'flask on ICE melts it: +1, stunned, tile becomes tarn' },
  '=': { name: 'BOIL', dmg: 2, stun: 0, line: 'flask in TARN boils: +2 damage' },
  '*': { name: 'STEAM', dmg: 0, stun: 1, line: 'flask in DRIFT steams blind: stunned, drift melts away' },
  '%': { name: 'SHRAPNEL', dmg: 1, stun: 0, line: 'flask on SCREE shatters: +1 and 1 to a foe beside it' },
};

export function reactionLine(foeTile) {
  const r = REACTIONS[foeTile];
  return r ? `Ground reaction: ${r.line}.` : 'Ground reaction: none here — lure it to ice/tarn/drift/scree, then flask.';
}

export function reactionFor(foeTile) {
  return REACTIONS[foeTile] || { name: 'NONE', dmg: 0, stun: 0 };
}

// --- v6: resolve ----------------------------------------------------
// Good answers bank resolve: reaching momentum x3, landing an
// opening strike, triggering a ground reaction, or a kill. Spend
// 2 on [5] mountain breath (+3 HP) or [6] surge (+3 on the next
// answer) — healing now versus ending the fight now is the choice.
export function gainResolve(player, why) {
  player.resolve = Math.min(6, (player.resolve || 0) + 1);
  return `+1 resolve (${why}, now ${player.resolve}/6)`;
}

export function resolveLine(player) {
  return `Resolve ${player.resolve || 0}/6: [5] breath +3 HP (cost 2) · [6] surge +3 next answer (cost 2)${player.surge ? ' · SURGE READY' : ''}`;
}

// --- v7: flanking and target priority -------------------------------
// One foe is a duel; two adjacent foes are a ring. Flanked (2+
// adjacent) every bite is +1 unless you brace, and the panel names
// the second foe's intent plus who to finish first: an opening, the
// lowest hp, or the one about to strike heavy. Breaking the ring
// with a shove is a real answer, not just damage.
export function flankLine(foes, player) {
  const adjacent = foes.filter((e) => e.hp > 0 &&
    Math.max(Math.abs(e.x - player.x), Math.abs(e.y - player.y)) <= 1);
  if (adjacent.length < 2) return 'Ring: open — one foe at a time, keep it that way.';
  const heavy = adjacent.find((e) => e.intent && (e.intent.kind === 'heavy' || e.intent.kind === 'windup'));
  const open = adjacent.find((e) => e.opening);
  const low = [...adjacent].sort((a, b) => a.hp - b.hp)[0];
  const first = open || heavy || low;
  return `FLANKED by ${adjacent.length}: bites +1 unless brace [3]; shove [1] breaks the ring. Finish first: ${first.kind} (hp ${first.hp}${first.opening ? ', OPENING' : ''}).`;
}

export function isFlanked(foes, player) {
  return foes.filter((e) => e.hp > 0 &&
    Math.max(Math.abs(e.x - player.x), Math.abs(e.y - player.y)) <= 1).length >= 2;
}

export function chainLine(player, foe) {
  const chain = (player.chain || []).map((k) => ANSWER_NAMES[k]).join(' → ') || 'none yet';
  const bonus = momentumBonus(player);
  const learned = foe && foe.adapted ? ` Foe learned: ${ANSWER_NAMES[foe.adapted]} (-1 if repeated).` : '';
  return `Momentum x${player.momentum || 0} (${chain})${bonus ? ` = +${bonus} dmg` : ''}: vary to build, repeat = adapts.${learned}`;
}
