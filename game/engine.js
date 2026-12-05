// SPARKCHAIN engine: pure game rules and state, no DOM. The UI in app.js
// renders this state; every rule the player sees is decided here.
//
// The twist: a word chain with a moving target and real decisions.
// Each word must start with the last letter of the word before it AND
// contain the current SPARK, a two-letter pair. Every third word the
// player CHOOSES the next spark: a steady one with many solutions, or a
// forge spark with few solutions that pays +10 on every word. Ending a
// word on a rare letter earns a setup bonus but makes the next word
// harder. Clean words build HEAT; at 5 heat the next word scores double
// in OVERDRIVE. Three mission chapters bank +8 seconds each. Sparks are
// always solvable: choices are dealt from real dictionary words that fit
// the current letter, so at least one legal word always exists.

import { WORDS, isWord, wordsStartingWith } from "./dictionary.js";
import { scoreBreakdown } from "./scoring.js";
import {
  createMissions, dailyTargetForSeed, gradeForRun, missionsDone,
  updateMissionsAfterWord, MISSION_TIME_BONUS,
} from "./missions.js";

const COMMON_SET = new Set(WORDS.slice(0, 4000));

export const RUN_SECONDS = 90;
export const MIN_WORD_LENGTH = 3;
export const SPARK_EVERY = 3;
export const HINT_COST_SECONDS = 5;
export const HEAT_MAX = 5;
export const OVERDRIVE_TIME_BONUS = 3;
export const FORGE_SPARK_BONUS = 10;
export const MAX_TIME_LEFT = 110;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function dailySeed(date = new Date()) {
  return date.getUTCFullYear() * 10000 + (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
}

export function isCommonWord(word) {
  return COMMON_SET.has(word);
}

export function createRun(seed) {
  const rng = mulberry32(seed);
  const starters = WORDS.slice(0, 3000).filter((w) => w.length >= 4 && w.length <= 6);
  const startWord = starters[Math.floor(rng() * starters.length)];
  const target = dailyTargetForSeed(seed);
  const state = {
    seed,
    rng,
    phase: "playing", // playing | choosing | over
    chain: [startWord],
    history: [{ word: startWord, spark: "" }],
    used: new Set([startWord]),
    spark: "",
    forgeBonus: 0,
    sparkChoice: null,
    sinceSpark: 0,
    score: 0,
    target,
    missions: createMissions(target),
    combo: 0,
    bestCombo: 0,
    heat: 0,
    overdriveArmed: false,
    overdrivesUsed: 0,
    mistakes: 0,
    timeLeft: RUN_SECONDS,
    lastGain: 0,
    lastBreakdown: null,
    lastEvents: [],
    bestWord: { word: "", gain: 0 },
    stranded: false,
    message: "",
  };
  state.spark = dealSpark(state);
  return state;
}

export function requiredLetter(state) {
  const last = state.chain[state.chain.length - 1];
  return last[last.length - 1];
}

function candidateWords(state) {
  const letter = requiredLetter(state);
  return wordsStartingWith(letter).filter((w) => !state.used.has(w) && w.length >= MIN_WORD_LENGTH);
}

// Every word that is legal right now (right letter, contains the spark).
export function legalWords(state) {
  return candidateWords(state).filter((w) => !state.spark || w.includes(state.spark));
}

// For every letter pair in a candidate word, how many candidates contain
// it. A spark is only dealt when several words can answer it.
function sparkSolutions(state) {
  const solutions = new Map();
  for (const word of candidateWords(state)) {
    const pairs = new Set();
    for (let i = 0; i + 1 < word.length; i++) pairs.add(word.slice(i, i + 2));
    for (const pair of pairs) solutions.set(pair, (solutions.get(pair) ?? 0) + 1);
  }
  return solutions;
}

export function dealSpark(state) {
  const solutions = sparkSolutions(state);
  const strong = [...solutions.entries()].filter(([, n]) => n >= 3).map(([pair]) => pair);
  const pool = strong.length > 0 ? strong : [...solutions.keys()];
  return pool[Math.floor(state.rng() * pool.length)] ?? "";
}

// The spark choice: one steady spark (many solutions) against one forge
// spark (few solutions, +10 per word). The player picks their risk.
export function makeSparkChoice(state) {
  const entries = [...sparkSolutions(state).entries()]
    .filter(([, n]) => n >= 3)
    .sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) {
    state.spark = dealSpark(state);
    state.forgeBonus = 0;
    state.sparkChoice = null;
    return null;
  }
  if (entries.length === 1) {
    state.spark = entries[0][0];
    state.forgeBonus = 0;
    state.sparkChoice = null;
    return null;
  }
  // Steady: plenty of answers. Forge: a real squeeze (a handful of
  // answers) but never a near-impossible three-word needle.
  const steadyPool = entries.filter(([, n]) => n >= 12);
  const steady = (steadyPool.length > 0 ? steadyPool : entries)[
    Math.floor(state.rng() * Math.min(3, (steadyPool.length > 0 ? steadyPool : entries).length))
  ];
  const forgeCandidates = entries.filter(([pair, n]) => pair !== steady[0] && n >= 4 && n <= 11);
  const forgePool = forgeCandidates.length > 0
    ? forgeCandidates
    : entries.filter(([pair]) => pair !== steady[0]);
  const forge = forgePool[Math.floor(state.rng() * forgePool.length)];
  state.sparkChoice = [
    { pair: steady[0], solutions: steady[1], forgeBonus: 0, label: "Steady" },
    { pair: forge[0], solutions: forge[1], forgeBonus: FORGE_SPARK_BONUS, label: "Forge" },
  ];
  state.phase = "choosing";
  return state.sparkChoice;
}

export function chooseSpark(state, index) {
  if (state.phase !== "choosing" || !state.sparkChoice) return null;
  const choice = state.sparkChoice[index] ?? state.sparkChoice[0];
  state.spark = choice.pair;
  state.forgeBonus = choice.forgeBonus;
  state.sparkChoice = null;
  state.sinceSpark = 0;
  state.phase = "playing";
  state.message = choice.forgeBonus > 0
    ? `Forge spark ${choice.pair.toUpperCase()} — +${choice.forgeBonus} on every word`
    : `Spark ${choice.pair.toUpperCase()} — ${choice.solutions} words fit`;
  return choice;
}

// After a word, make sure the chain can continue: no candidates at all
// ends the run stranded; a spark with no answers triggers a free choice.
function ensurePlayable(state) {
  const candidates = candidateWords(state);
  if (candidates.length === 0) {
    state.stranded = true;
    state.phase = "over";
    return false;
  }
  if (state.phase === "playing" && state.spark && !candidates.some((w) => w.includes(state.spark))) {
    makeSparkChoice(state);
    if (state.phase === "choosing") {
      state.lastEvents.push("The chain moved on — pick a fresh spark, free");
    }
  }
  return true;
}

export function findHintWord(state) {
  const all = legalWords(state);
  if (all.length === 0) return null;
  // Prefer everyday words for hints so suggestions feel fair; fall back to
  // the full dictionary only when no common word fits.
  const common = all.filter((w) => COMMON_SET.has(w));
  const candidates = common.length > 0 ? common : all;
  const sorted = [...candidates].sort((a, b) => a.length - b.length);
  return sorted[Math.floor(state.rng() * Math.min(6, sorted.length))];
}

export function judgeWord(state, raw) {
  const word = String(raw ?? "").trim().toLowerCase();
  const letter = requiredLetter(state);
  if (word.length < MIN_WORD_LENGTH) {
    return { ok: false, reason: `Too short — words need ${MIN_WORD_LENGTH}+ letters` };
  }
  if (!/^[a-z]+$/.test(word)) {
    return { ok: false, reason: "Letters only, please" };
  }
  if (word[0] !== letter) {
    return { ok: false, reason: `Must start with ${letter.toUpperCase()}` };
  }
  if (state.spark && !word.includes(state.spark)) {
    return { ok: false, reason: `Missing the spark ${state.spark.toUpperCase()} — your word must contain it` };
  }
  if (state.used.has(word)) {
    return { ok: false, reason: "Already in this chain — find a fresh word" };
  }
  if (!isWord(word)) {
    return { ok: false, reason: "Not in the dictionary" };
  }
  return { ok: true, word };
}

// The live preview: the same checks judgeWord makes, shown while typing,
// plus the exact points the word would earn and the ending it leaves.
export function previewWord(state, raw) {
  const word = String(raw ?? "").trim().toLowerCase();
  const letter = requiredLetter(state);
  const empty = word.length === 0;
  const checks = [
    {
      id: "start",
      label: `Starts with ${letter.toUpperCase()}`,
      ok: !empty && word[0] === letter,
      pending: empty,
    },
    {
      id: "spark",
      label: state.spark ? `Contains ${state.spark.toUpperCase()}` : "No spark",
      ok: !empty && (!state.spark || word.includes(state.spark)),
      pending: empty,
    },
    {
      id: "length",
      label: `${MIN_WORD_LENGTH}+ letters`,
      ok: word.length >= MIN_WORD_LENGTH,
      pending: empty,
    },
    {
      id: "fresh",
      label: "Not used yet",
      ok: !empty && !state.used.has(word),
      pending: empty,
    },
    {
      id: "dictionary",
      label: "In dictionary",
      ok: !empty && isWord(word),
      pending: word.length < MIN_WORD_LENGTH,
    },
  ];
  const verdict = empty ? { ok: false } : judgeWord(state, word);
  return {
    word,
    checks,
    ok: verdict.ok === true,
    reason: verdict.ok ? "" : verdict.reason ?? "",
    breakdown: verdict.ok ? scoreBreakdown(state, word) : null,
  };
}

export function playWord(state, raw) {
  if (state.phase === "choosing") {
    return { ok: false, reason: "Pick your next spark first", choosing: true };
  }
  if (state.phase !== "playing") return { ok: false, reason: "The run is over" };

  const verdict = judgeWord(state, raw);
  if (!verdict.ok) {
    state.combo = 0;
    state.heat = Math.max(0, state.heat - 2);
    if (state.heat < HEAT_MAX) state.overdriveArmed = false;
    state.mistakes += 1;
    state.lastEvents = [];
    state.message = verdict.reason;
    return verdict;
  }

  const word = verdict.word;
  const breakdown = scoreBreakdown(state, word);
  const gain = breakdown.total;
  const wasOverdrive = state.overdriveArmed;

  state.history.push({ word, spark: state.spark, gain, setupLabel: breakdown.setup.label });
  state.chain.push(word);
  state.used.add(word);
  state.combo += 1;
  state.bestCombo = Math.max(state.bestCombo, state.combo);
  state.score += gain;
  state.lastGain = gain;
  state.lastBreakdown = breakdown;
  if (gain > state.bestWord.gain) state.bestWord = { word, gain };
  state.sinceSpark += 1;

  const events = [];
  if (wasOverdrive) {
    state.overdriveArmed = false;
    state.overdrivesUsed += 1;
    state.heat = 0;
    state.timeLeft = Math.min(MAX_TIME_LEFT, state.timeLeft + OVERDRIVE_TIME_BONUS);
    events.push(`OVERDRIVE cashed · +${OVERDRIVE_TIME_BONUS}s`);
  } else {
    state.heat += word.length >= 7 ? 2 : 1;
    if (state.heat >= HEAT_MAX) {
      state.heat = HEAT_MAX;
      state.overdriveArmed = true;
      events.push("OVERDRIVE armed — next word scores double");
    }
  }

  const completed = updateMissionsAfterWord(state, word, breakdown);
  for (const mission of completed) {
    state.timeLeft = Math.min(MAX_TIME_LEFT, state.timeLeft + MISSION_TIME_BONUS);
    events.push(`Mission complete: ${mission.title} · +${MISSION_TIME_BONUS}s`);
  }
  state.lastEvents = events;
  state.message = `+${gain}`;

  if (state.sinceSpark >= SPARK_EVERY) {
    makeSparkChoice(state);
    if (state.phase !== "choosing") {
      state.sinceSpark = 0;
      state.message = `+${gain} · new spark ${state.spark.toUpperCase()}`;
    }
  }
  ensurePlayable(state);
  return { ok: true, word, gain, breakdown, events };
}

export function useHint(state) {
  if (state.phase !== "playing") return null;
  const word = findHintWord(state);
  if (!word) return null;
  state.timeLeft = Math.max(0, state.timeLeft - HINT_COST_SECONDS);
  state.message = `Hint: try ${word.toUpperCase()} (−${HINT_COST_SECONDS}s)`;
  if (state.timeLeft <= 0) state.phase = "over";
  return word;
}

export function tick(state, seconds) {
  if (state.phase !== "playing") return; // choosing a spark pauses the clock
  state.timeLeft = Math.max(0, state.timeLeft - seconds);
  if (state.timeLeft <= 0) state.phase = "over";
}

export function endRun(state) {
  state.phase = "over";
  state.timeLeft = 0;
}

export function runSummary(state) {
  const played = state.chain.slice(1);
  const longest = played.reduce((best, w) => (w.length > best.length ? w : best), "");
  const attempts = played.length + state.mistakes;
  const { grade, label } = gradeForRun(state);
  return {
    score: state.score,
    target: state.target,
    targetBeaten: state.score >= state.target,
    grade,
    title: label,
    wordsPlayed: played.length,
    longestWord: longest,
    bestWord: state.bestWord.word,
    bestWordGain: state.bestWord.gain,
    bestCombo: state.bestCombo,
    overdrivesUsed: state.overdrivesUsed,
    mistakes: state.mistakes,
    accuracy: attempts === 0 ? 100 : Math.round((played.length / attempts) * 100),
    missionsDone: missionsDone(state),
    missionsTotal: state.missions.length,
    stranded: state.stranded,
  };
}
