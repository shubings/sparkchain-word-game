// SPARKCHAIN engine: pure game rules and state, no DOM. The UI in app.js
// renders this state; every rule the player sees is decided here.
//
// The twist: a word chain with a moving target. Each word must start with
// the last letter of the word before it AND contain the current SPARK, a
// two-letter pair dealt by the game. Every third accepted word deals a new
// spark. Sparks are always solvable: the engine deals a spark by sampling a
// real dictionary word that starts with the required letter and taking one
// of its letter pairs, so at least one legal word always exists.

import { WORDS, isWord, wordsStartingWith } from "./dictionary.js";

const COMMON_SET = new Set(WORDS.slice(0, 4000));

export const RUN_SECONDS = 75;
export const MIN_WORD_LENGTH = 3;
export const SPARK_EVERY = 3;
export const HINT_COST_SECONDS = 5;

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

export function createRun(seed) {
  const rng = mulberry32(seed);
  const starters = WORDS.slice(0, 3000).filter((w) => w.length >= 4 && w.length <= 6);
  const startWord = starters[Math.floor(rng() * starters.length)];
  const state = {
    seed,
    rng,
    phase: "playing",
    chain: [startWord],
    history: [{ word: startWord, spark: "" }],
    used: new Set([startWord]),
    spark: "",
    sinceSpark: 0,
    score: 0,
    combo: 0,
    bestCombo: 0,
    mistakes: 0,
    timeLeft: RUN_SECONDS,
    lastGain: 0,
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

export function dealSpark(state) {
  const candidates = candidateWords(state);
  if (candidates.length === 0) return "";
  // Count, for every letter pair that appears in a candidate, how many
  // candidates contain it. Deal only pairs with several solutions so the
  // chain cannot strand on the next letter after one play.
  const solutions = new Map();
  for (const word of candidates) {
    const pairs = new Set();
    for (let i = 0; i + 1 < word.length; i++) pairs.add(word.slice(i, i + 2));
    for (const pair of pairs) solutions.set(pair, (solutions.get(pair) ?? 0) + 1);
  }
  const strong = [...solutions.entries()].filter(([, n]) => n >= 3).map(([pair]) => pair);
  const pool = strong.length > 0 ? strong : [...solutions.keys()];
  return pool[Math.floor(state.rng() * pool.length)] ?? "";
}

export function ensurePlayable(state) {
  const candidates = candidateWords(state);
  if (candidates.length === 0) return false;
  if (!state.spark || !candidates.some((w) => w.includes(state.spark))) {
    state.spark = dealSpark(state);
    state.sinceSpark = 0;
  }
  return candidates.some((w) => !state.spark || w.includes(state.spark));
}

export function findHintWord(state) {
  const all = candidateWords(state).filter((w) => !state.spark || w.includes(state.spark));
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
    return { ok: false, reason: `Missing the spark ${state.spark.toUpperCase()}` };
  }
  if (state.used.has(word)) {
    return { ok: false, reason: "Already in this chain" };
  }
  if (!isWord(word)) {
    return { ok: false, reason: "Not in the dictionary" };
  }
  return { ok: true, word };
}

export function scoreFor(state, word) {
  const base = word.length * word.length;
  const comboBonus = state.combo * 5;
  const longBonus = word.length >= 7 ? 50 : 0;
  const sparkCount = state.spark ? word.split(state.spark).length - 1 : 0;
  const doubleSparkBonus = sparkCount >= 2 ? 25 : 0;
  return base + comboBonus + longBonus + doubleSparkBonus;
}

export function playWord(state, raw) {
  if (state.phase !== "playing") return { ok: false, reason: "The run is over" };
  const verdict = judgeWord(state, raw);
  if (!verdict.ok) {
    state.combo = 0;
    state.mistakes += 1;
    state.message = verdict.reason;
    return verdict;
  }
  const gain = scoreFor(state, verdict.word);
  state.history.push({ word: verdict.word, spark: state.spark, gain });
  state.chain.push(verdict.word);
  state.used.add(verdict.word);
  state.combo += 1;
  state.bestCombo = Math.max(state.bestCombo, state.combo);
  state.score += gain;
  state.lastGain = gain;
  state.sinceSpark += 1;
  state.message = `+${gain}`;
  if (state.sinceSpark >= SPARK_EVERY) {
    state.sinceSpark = 0;
    state.spark = dealSpark(state);
    state.message = `+${gain} · new spark ${state.spark.toUpperCase()}`;
  }
  ensurePlayable(state);
  return { ok: true, word: verdict.word, gain };
}

export function useHint(state) {
  if (state.phase !== "playing") return null;
  const word = findHintWord(state);
  if (!word) return null;
  state.timeLeft = Math.max(0, state.timeLeft - HINT_COST_SECONDS);
  state.message = `Hint: try ${word.toUpperCase()} (−${HINT_COST_SECONDS}s)`;
  return word;
}

export function tick(state, seconds) {
  if (state.phase !== "playing") return;
  state.timeLeft = Math.max(0, state.timeLeft - seconds);
  if (state.timeLeft <= 0) state.phase = "over";
}

export function endRun(state) {
  state.phase = "over";
  state.timeLeft = 0;
}

export function rankTitle(state) {
  const words = state.chain.length - 1;
  if (state.score >= 900) return "Chain Master";
  if (state.score >= 600) return "Spark Virtuoso";
  if (state.score >= 400) return "Chain Builder";
  if (state.score >= 200) return "Wordsmith";
  if (words >= 5) return "Spark Chaser";
  return "Spark Novice";
}

export function runSummary(state) {
  const played = state.chain.slice(1);
  const longest = played.reduce((best, w) => (w.length > best.length ? w : best), "");
  const attempts = played.length + state.mistakes;
  return {
    score: state.score,
    wordsPlayed: played.length,
    longestWord: longest,
    bestCombo: state.bestCombo,
    mistakes: state.mistakes,
    accuracy: attempts === 0 ? 100 : Math.round((played.length / attempts) * 100),
    title: rankTitle(state),
  };
}
