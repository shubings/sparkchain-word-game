// SPARKCHAIN UI: renders engine state, wires keyboard and mouse controls,
// and runs the clock. All rules live in engine.js; this file only shows
// them. Screenshot states (?shot=start|play|end&seed=N) drive the real
// engine with scripted legal plays so the pictures show genuine gameplay.

import {
  createRun, dailySeed, endRun, findHintWord, playWord, requiredLetter,
  runSummary, tick, useHint, RUN_SECONDS,
} from "./engine.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed")) || dailySeed();
const shot = params.get("shot");

let state = null;
let timerId = null;

$("seedLabel").textContent = `Daily seed ${seed}`;

function showScreen(name) {
  for (const id of ["startScreen", "playScreen", "endScreen"]) {
    $(id).classList.toggle("hidden", id !== name);
  }
}

function tilesFor(word, spark) {
  const upper = word.toUpperCase();
  const sparkAt = spark ? word.indexOf(spark) : -1;
  return [...upper].map((ch, i) => {
    const classes = ["tile"];
    if (i === upper.length - 1) classes.push("hot");
    if (sparkAt >= 0 && (i === sparkAt || i === sparkAt + 1)) classes.push("spark-hit");
    return `<span class="${classes.join(" ")}">${ch}</span>`;
  }).join("");
}

function renderChain(el, history) {
  el.innerHTML = history.map((entry, i) => {
    const arrow = i === 0 ? "" : '<span class="chain-arrow">→</span>';
    const gain = entry.gain ? `<span class="gain-badge">+${entry.gain}</span>` : "";
    return `${arrow}<span class="chain-word">${tilesFor(entry.word, entry.spark)}${gain}</span>`;
  }).join("");
}

function render(messageKind) {
  $("timeValue").textContent = Math.ceil(state.timeLeft);
  $("scoreValue").textContent = state.score;
  $("comboValue").textContent = `×${state.combo}`;
  $("sparkValue").textContent = state.spark ? state.spark.toUpperCase() : "—";
  const untilNext = 3 - state.sinceSpark;
  $("sparkUntil").textContent = state.spark
    ? `next spark in ${untilNext} word${untilNext === 1 ? "" : "s"}`
    : "";
  $("nextLetter").textContent = requiredLetter(state).toUpperCase();
  $("chainCount").textContent = `· ${state.chain.length - 1} played`;
  const fill = $("timerFill");
  fill.style.width = `${(state.timeLeft / RUN_SECONDS) * 100}%`;
  fill.classList.toggle("low", state.timeLeft <= 10);
  renderChain($("chainView"), state.history);
  const msg = $("messageView");
  msg.textContent = state.message;
  msg.className = `message ${messageKind ?? ""}`;
}

function showEnd() {
  const summary = runSummary(state);
  $("rankTitle").textContent = `${summary.title} · ${summary.accuracy}% accuracy`;
  $("finalScore").textContent = summary.score;
  $("finalWords").textContent = summary.wordsPlayed;
  $("finalLongest").textContent = summary.longestWord || "—";
  $("finalCombo").textContent = `×${summary.bestCombo}`;
  renderChain($("finalChain"), state.history);
  showScreen("endScreen");
}

function startClock() {
  stopClock();
  let last = performance.now();
  timerId = setInterval(() => {
    const now = performance.now();
    tick(state, (now - last) / 1000);
    last = now;
    render();
    if (state.phase === "over") {
      stopClock();
      showEnd();
    }
  }, 200);
}

function stopClock() {
  if (timerId) clearInterval(timerId);
  timerId = null;
}

function beginRun() {
  state = createRun(seed);
  state.message = "Chain from the start word — good luck!";
  showScreen("playScreen");
  render();
  $("wordInput").value = "";
  $("wordInput").focus();
  startClock();
}

$("startButton").addEventListener("click", beginRun);
$("againButton").addEventListener("click", beginRun);

$("entryForm").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!state || state.phase !== "playing") return;
  const input = $("wordInput");
  const result = playWord(state, input.value);
  if (result.ok) {
    input.value = "";
    render("good");
  } else {
    input.classList.remove("shake");
    void input.offsetWidth;
    input.classList.add("shake");
    input.select();
    render("bad");
  }
  if (state.phase === "over") {
    stopClock();
    showEnd();
  }
});

$("hintButton").addEventListener("click", () => {
  if (!state || state.phase !== "playing") return;
  const word = useHint(state);
  if (word) {
    $("wordInput").value = word;
    render("good");
  } else {
    state.message = "No hint available";
    render("bad");
  }
  $("wordInput").focus();
});

$("endButton").addEventListener("click", () => {
  if (!state) return;
  endRun(state);
  stopClock();
  showEnd();
});

// Screenshot states: play real legal words through the engine, then freeze
// the clock so the picture shows a genuine mid-run or finished board.
function scriptedPlays(count) {
  for (let i = 0; i < count; i++) {
    const word = findHintWord(state);
    if (!word) break;
    playWord(state, word);
  }
}

if (shot === "play") {
  state = createRun(seed);
  scriptedPlays(6);
  state.timeLeft = 42;
  state.message = "Nice chain — keep the combo alive!";
  showScreen("playScreen");
  render("good");
  $("wordInput").value = findHintWord(state) ?? "";
} else if (shot === "feedback") {
  state = createRun(seed);
  scriptedPlays(4);
  state.timeLeft = 41;
  const wrong = requiredLetter(state) === "z" ? "apple" : "zebra";
  playWord(state, wrong); // wrong start letter: shows the reason chip
  showScreen("playScreen");
  render("bad");
  $("wordInput").value = wrong.toUpperCase();
} else if (shot === "end") {
  state = createRun(seed);
  scriptedPlays(11);
  endRun(state);
  showEnd();
} else {
  showScreen("startScreen");
}
