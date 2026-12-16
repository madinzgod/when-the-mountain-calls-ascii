// combat.js — ordinary encounters with a real choice.
// Every foe telegraphs its next move. You answer: strike, shove it
// onto bad ground, throw a flask, brace, or simply walk away.

export const FOES = {
  wolf: { glyph: 'w', name: 'Pass Wolf', hp: 5, bite: 2 },
  ram: { glyph: 'r', name: 'Stone Ram', hp: 7, bite: 3 },
  wraith: { glyph: 'W', name: 'Curse Wraith', hp: 4, bite: 3 },
  beast: { glyph: 'B', name: 'The Beast', hp: 14, bite: 4 },
};

// Intents cycle with intent: stalk in, wind up the heavy hit,
// guard when hurt. The panel always names what happens next turn.
export function chooseIntent(foe, dist, rng) {
  if (foe.stunned > 0) return { kind: 'stunned', label: 'stunned — it loses this turn' };
  const hurt = foe.hp <= FOES[foe.kind].hp / 2;
  if (hurt && foe.lastIntent !== 'guard' && rng.chance(0.55)) {
    return { kind: 'guard', label: 'GUARDS — your strike is halved, shove or flask instead' };
  }
  if (dist <= 1 && foe.lastIntent !== 'windup') {
    return { kind: 'windup', label: `WINDS UP — heavy hit for ${FOES[foe.kind].bite + 2} next turn if you stay` };
  }
  if (foe.lastIntent === 'windup') {
    return { kind: 'heavy', label: 'STRIKES NOW — brace [3], shove [1], or step away' };
  }
  if (dist === 2 && foe.kind !== 'wraith') {
    return { kind: 'lunge', label: 'will LUNGE two tiles and bite — sidestep or brace' };
  }
  return { kind: 'stalk', label: 'stalks toward you' };
}

export function strikeDamage(player) {
  return (player.gear.has('pitons') ? 3 : 2) + (player.focus ? 1 : 0);
}

// Shoving onto scree or ice, or into rock, is the mountain fighting
// for you: bonus damage and a lost turn. On flat path it just moves.
export function shoveResult(tileBeyond) {
  if (tileBeyond === '%') return { damage: 3, stun: 1, text: 'into the scree — it tumbles, stunned' };
  if (tileBeyond === '~') return { damage: 2, stun: 1, text: 'across the ice — legs everywhere, stunned' };
  if (tileBeyond === '#' || tileBeyond === 'T' || tileBeyond === '*') {
    return { damage: 2, stun: 1, text: 'into the rock — stunned' };
  }
  if (tileBeyond === '=') return { damage: 2, stun: 1, text: 'into the tarn — soaked and stunned' };
  return { damage: 0, stun: 0, text: 'back a step' };
}

export function incomingDamage(foe, intent, player) {
  let dmg = FOES[foe.kind].bite + (intent.kind === 'heavy' ? 2 : 0);
  if (foe.kind === 'wolf' && (player.momentum || 0) >= 2) dmg -= 1; // pack nerve
  if (foe.kind === 'beast' && foe.hp <= FOES.beast.hp / 2) dmg += 1; // phase rage
  if (player.bracing) dmg = Math.ceil(dmg / 2);
  if (foe.kind === 'wraith' && player.gear.has('bell')) dmg -= 1;
  if (foe.kind === 'wraith' && player.gear.has('bell') && player.gear.has('lantern')) dmg -= 1;
  return Math.max(1, dmg);
}
