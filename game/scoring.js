// SPARKCHAIN scoring: every point a word earns, broken into parts the
// player can see before playing. The strategic heart is the SETUP bonus:
// the letter your word ends with decides how hard the next word is, so a
// word that leaves a rare letter earns more now but risks the chain next.

import { wordsStartingWith } from "./dictionary.js";

// How many dictionary words start with a letter decides how hard it is to
// chain from. Rare letters pay a setup bonus when you dare to end on them.
export function setupTierForLetter(letter) {
  const pool = wordsStartingWith(letter).length;
  if (pool >= 350) return { letter, pool, label: "Easy", bonus: 0 };
  if (pool >= 150) return { letter, pool, label: "Steady", bonus: 10 };
  if (pool >= 60) return { letter, pool, label: "Tricky", bonus: 20 };
  if (pool >= 20) return { letter, pool, label: "Hard", bonus: 35 };
  return { letter, pool, label: "Daredevil", bonus: 50 };
}

export function endingForecast(word) {
  if (!word) return null;
  return setupTierForLetter(word[word.length - 1]);
}

export function countSparkUses(word, spark) {
  if (!spark) return 0;
  return word.split(spark).length - 1;
}

// The full price of a word, part by part. The live preview shows this
// before the player commits, and the play banner repeats it after.
export function scoreBreakdown(state, word) {
  const parts = [];
  const add = (label, points) => {
    if (points > 0) parts.push({ label, points });
  };

  const base = word.length * word.length;
  add(`length ${word.length}²`, base);

  const comboBonus = state.combo * 5;
  add(`combo ×${state.combo}`, comboBonus);

  const longBonus = word.length >= 7 ? 50 : 0;
  add("7+ letters", longBonus);

  const sparkUses = countSparkUses(word, state.spark);
  const doubleSparkBonus = sparkUses >= 2 ? 25 : 0;
  add("spark twice", doubleSparkBonus);

  const setup = endingForecast(word);
  add(`setup ${setup.label} ${setup.letter.toUpperCase()}`, setup.bonus);

  const forgeBonus = state.forgeBonus || 0;
  add("forge spark", forgeBonus);

  const subtotal = base + comboBonus + longBonus + doubleSparkBonus + setup.bonus + forgeBonus;
  const multiplier = state.overdriveArmed ? 2 : 1;
  const total = subtotal * multiplier;

  return { parts, subtotal, multiplier, total, setup, sparkUses };
}

export function formatBreakdown(breakdown) {
  const bits = breakdown.parts.map((p) => `${p.label} +${p.points}`);
  if (breakdown.multiplier > 1) bits.push(`OVERDRIVE ×${breakdown.multiplier}`);
  return bits.join(" · ");
}
