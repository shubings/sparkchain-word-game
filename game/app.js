// SPARKCHAIN UI: renders engine state, wires keyboard and mouse controls,
// shows the live word preview, and runs the clock. All rules live in
// engine.js, scoring.js and missions.js; this file only shows them.
// Screenshot states (?shot=cover|howto|choice|end&seed=N) drive the real
// engine with scripted legal plays so the pictures show genuine gameplay.

import {
  chooseSpark, createRun, dailySeed, endRun, isCommonWord, legalWords,
  playWord, previewWord, requiredLetter, runSummary, tick, useHint,
  HEAT_MAX, RUN_SECONDS, SPARK_EVERY,
} from "./engine.js";
import { formatBreakdown, scoreBreakdown } from "./scoring.js";
import { chapterName, currentChapter } from "./missions.js";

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

function tilesFor(word, spark, { big = false, best = false } = {}) {
  const upper = word.toUpperCase();
  const sparkAt = spark ? word.indexOf(spark) : -1;
  return [...upper].map((ch, i) => {
    const classes = ["tile"];
    if (big) classes.push("big");
    if (best) classes.push("best");
    if (i === upper.length - 1) classes.push("hot");
    if (sparkAt >= 0 && (i === sparkAt || i === sparkAt + 1)) classes.push("spark-hit");
    return `<span class="${classes.join(" ")}">${ch}</span>`;
  }).join("");
}

function renderChain(el, history, bestWord = "") {
  el.innerHTML = history.map((entry, i) => {
    const arrow = i === 0 ? "" : '<span class="chain-arrow">→</span>';
    const gain = entry.gain ? `<span class="gain-badge">+${entry.gain}</span>` : "";
    const setup = entry.setupLabel && entry.setupLabel !== "Easy"
      ? `<span class="setup-badge">${entry.setupLabel}</span>` : "";
    const star = entry.word === bestWord && bestWord ? " ★" : "";
    return `${arrow}<span class="chain-word">${tilesFor(entry.word, entry.spark, { best: entry.word === bestWord && !!bestWord })}${gain}${setup}${star}</span>`;
  }).join("");
}

function renderMissions() {
  $("missionHead").textContent = `Missions · ${chapterName(currentChapter(state))}`;
  $("missionList").innerHTML = state.missions.map((m) => `
    <div class="mission-row ${m.done ? "done" : ""}">
      <span class="m-progress">${m.done ? "✓" : `${m.progress}/${m.goal}`}</span>
      <span class="m-title">${m.done ? "✓ " : ""}${m.title}</span><br>
      <span class="m-detail">${m.detail} · +8s</span>
    </div>`).join("");
}

function renderPreview() {
  const input = $("wordInput");
  if (state.phase === "choosing") {
    $("previewChips").innerHTML =
      '<span class="check-chip">Pick your next spark — live checks resume after</span>';
    $("previewScore").textContent = "";
    return null;
  }
  const preview = previewWord(state, input.value);
  $("previewChips").innerHTML = preview.checks.map((check) => {
    const cls = check.pending ? "" : check.ok ? "ok" : "fail";
    const mark = check.pending ? "·" : check.ok ? "✓" : "✗";
    return `<span class="check-chip ${cls}">${mark} ${check.label}</span>`;
  }).join("");
  const scoreEl = $("previewScore");
  if (preview.ok && preview.breakdown) {
    const b = preview.breakdown;
    scoreEl.textContent = `+${b.total} pts · ends ${b.setup.letter.toUpperCase()} (${b.setup.label} +${b.setup.bonus})`;
    scoreEl.className = "preview-score";
  } else if (preview.word.length > 0) {
    scoreEl.textContent = preview.reason;
    scoreEl.className = "preview-score bad";
  } else {
    scoreEl.textContent = "";
    scoreEl.className = "preview-score";
  }
  return preview;
}

function renderChoice() {
  const panel = $("choicePanel");
  const choosing = state.phase === "choosing" && state.sparkChoice;
  panel.classList.toggle("hidden", !choosing);
  $("entryForm").classList.toggle("hidden", choosing);
  if (!choosing) return;
  $("choiceOptions").innerHTML = state.sparkChoice.map((choice, i) => `
    <button type="button" class="choice-button ${choice.forgeBonus > 0 ? "forge" : ""}" data-choice="${i}">
      <span class="c-pair">${choice.pair.toUpperCase()}</span><span class="c-label">${i + 1} · ${choice.label}</span>
      <span class="c-detail">${choice.solutions} words fit${choice.forgeBonus > 0 ? ` · +${choice.forgeBonus} on every word` : " · safe and steady"}</span>
    </button>`).join("");
  for (const button of $("choiceOptions").querySelectorAll("[data-choice]")) {
    button.addEventListener("click", () => pickSpark(Number(button.dataset.choice)));
  }
}

function render(messageKind) {
  $("timeValue").textContent = Math.ceil(state.timeLeft);
  $("scoreValue").textContent = state.score;
  $("targetValue").textContent = state.target;
  $("targetFill").style.width = `${Math.min(100, (state.score / state.target) * 100)}%`;
  $("comboValue").textContent = `×${state.combo}`;
  $("heatPips").innerHTML = Array.from({ length: HEAT_MAX }, (_, i) => {
    const cls = state.overdriveArmed ? "armed" : i < state.heat ? "on" : "";
    return `<span class="heat-pip ${cls}"></span>`;
  }).join("");
  const heatLabel = $("heatLabel");
  heatLabel.textContent = state.overdriveArmed
    ? "OVERDRIVE armed — next word ×2!"
    : `Heat ${state.heat}/${HEAT_MAX} · ${HEAT_MAX - state.heat} to OVERDRIVE`;
  heatLabel.className = `heat-label ${state.overdriveArmed ? "armed" : ""}`;

  $("sparkValue").textContent = state.phase === "choosing"
    ? "PICK →"
    : state.spark ? state.spark.toUpperCase() : "—";
  const untilNext = SPARK_EVERY - state.sinceSpark;
  $("sparkUntil").textContent = state.phase === "choosing"
    ? "choose your next spark"
    : state.spark
      ? `${state.forgeBonus > 0 ? `forge +${state.forgeBonus} · ` : ""}your pick in ${untilNext} word${untilNext === 1 ? "" : "s"}`
      : "";

  const lastEntry = state.history[state.history.length - 1];
  $("currentTiles").innerHTML = tilesFor(lastEntry.word, lastEntry.spark, { big: true });
  $("nextLetter").textContent = requiredLetter(state).toUpperCase();
  $("chainCount").textContent = `· ${state.chain.length - 1} played`;

  const fill = $("timerFill");
  fill.style.width = `${Math.min(100, (state.timeLeft / RUN_SECONDS) * 100)}%`;
  fill.classList.toggle("low", state.timeLeft <= 10);
  $("timeValue").classList.toggle("low", state.timeLeft <= 10 && state.phase === "playing");

  renderChain($("chainView"), state.history);
  renderMissions();
  renderChoice();

  const msg = $("messageView");
  msg.textContent = state.message;
  msg.className = `message ${messageKind ?? ""}`;
  $("breakdownView").textContent = state.lastBreakdown
    ? `${lastEntry.word.toUpperCase()}: ${formatBreakdown(state.lastBreakdown)}` : "";
  $("eventsView").textContent = state.lastEvents.join(" · ");

  renderPreview();
}

function showEnd() {
  const summary = runSummary(state);
  $("gradeBadge").textContent = summary.grade;
  $("rankTitle").textContent = `${summary.title} · ${summary.accuracy}% accuracy`;
  const verdict = $("targetVerdict");
  verdict.textContent = summary.targetBeaten
    ? `Daily target ${summary.target} beaten by ${summary.score - summary.target} points!`
    : `${summary.target - summary.score} points short of the daily target ${summary.target}`;
  verdict.className = `target-verdict ${summary.targetBeaten ? "beaten" : ""}`;
  $("finalScore").textContent = summary.score;
  $("finalWords").textContent = summary.wordsPlayed;
  $("finalBest").textContent = summary.bestWord
    ? `${summary.bestWord.toUpperCase()} +${summary.bestWordGain}` : "—";
  $("finalCombo").textContent = `×${summary.bestCombo}`;
  $("finalAccuracy").textContent = `${summary.accuracy}%`;
  $("finalOverdrives").textContent = summary.overdrivesUsed;
  renderChain($("finalChain"), state.history, summary.bestWord);
  $("finalMissions").innerHTML = state.missions.map((m) => `
    <div class="final-mission-row ${m.done ? "done" : ""}">${m.done ? "✓" : "✗"} ${m.title} — ${m.detail}</div>`).join("");
  const chainBlocks = state.chain.slice(1).map((w) => "■".repeat(Math.min(w.length, 8))).join(" ");
  $("shareText").textContent =
    `SPARKCHAIN ${seed} · ${summary.score} pts · Grade ${summary.grade}\n` +
    `Target ${summary.target} ${summary.targetBeaten ? "beaten ✓" : "missed"} · ${summary.wordsPlayed} words · best ${summary.bestWord.toUpperCase()}\n` +
    chainBlocks;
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
  renderPreview();
  $("wordInput").focus();
  startClock();
}

function pickSpark(index) {
  if (!state || state.phase !== "choosing") return;
  chooseSpark(state, index);
  render("good");
  $("wordInput").value = "";
  renderPreview();
  $("wordInput").focus();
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

$("wordInput").addEventListener("input", () => {
  if (state && state.phase === "playing") renderPreview();
});

document.addEventListener("keydown", (event) => {
  if (!state || state.phase !== "choosing") return;
  if (event.key === "1") pickSpark(0);
  if (event.key === "2") pickSpark(1);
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
  if (state.phase === "over") {
    stopClock();
    showEnd();
    return;
  }
  $("wordInput").focus();
});

$("endButton").addEventListener("click", () => {
  if (!state) return;
  endRun(state);
  stopClock();
  showEnd();
});

$("copyButton").addEventListener("click", async () => {
  const text = $("shareText").textContent;
  try {
    await navigator.clipboard.writeText(text);
    $("copyButton").textContent = "Copied!";
  } catch {
    $("copyButton").textContent = "Copy the text above";
  }
});

// Start screen: today's start word, first spark, target and missions.
function renderStart() {
  const previewRun = createRun(seed);
  $("todayCard").innerHTML =
    `Today: start <strong>${previewRun.chain[0].toUpperCase()}</strong> · spark <strong>${previewRun.spark.toUpperCase()}</strong><br>` +
    `Daily target <strong>${previewRun.target} pts</strong> · same for everyone`;
  $("missionsPreview").innerHTML = previewRun.missions.map((m) =>
    `<span class="mission-chip"><b>Ch.${m.chapter}</b> ${m.title}: ${m.detail}</span>`).join("");
  showScreen("startScreen");
}

// Screenshot states: a scripted player picks the highest-scoring common
// legal word each turn (and the forge spark when choosing), so pictures
// show a genuine, well-played run through the real engine.
function scriptedWord() {
  const legal = legalWords(state);
  if (legal.length === 0) return null;
  // A believable strong player: everyday words of 4-8 letters, choosing
  // the best-scoring one (length, combo and setup all count).
  const common = legal.filter((w) => isCommonWord(w) && w.length >= 4 && w.length <= 8);
  const pool = common.length > 0 ? common : legal;
  let best = null;
  let bestScore = -1;
  for (const word of pool) {
    const score = scoreBreakdown(state, word).total;
    if (score > bestScore) {
      bestScore = score;
      best = word;
    }
  }
  return best;
}

function scriptedPlays(count, { stopAtChoice = false } = {}) {
  for (let i = 0; i < count; i++) {
    if (state.phase === "choosing") {
      if (stopAtChoice) return;
      chooseSpark(state, 1); // scripted player takes the forge spark
    }
    const word = scriptedWord();
    if (!word) break;
    playWord(state, word);
    if (state.phase === "over") break;
  }
}

if (shot === "cover" || shot === "play") {
  state = createRun(seed);
  scriptedPlays(6);
  if (state.phase === "choosing") chooseSpark(state, 1);
  state.timeLeft = 49;
  state.message = state.overdriveArmed
    ? "OVERDRIVE armed — this word scores double!"
    : "Nice chain — heat is building!";
  showScreen("playScreen");
  render("good");
  $("wordInput").value = scriptedWord() ?? "";
  renderPreview();
} else if (shot === "choice" || shot === "feedback") {
  state = createRun(seed);
  scriptedPlays(3, { stopAtChoice: true });
  state.timeLeft = 71;
  state.message = "Three words chained — time to pick a spark";
  showScreen("playScreen");
  render("good");
} else if (shot === "end") {
  state = createRun(seed);
  scriptedPlays(12);
  endRun(state);
  showEnd();
} else {
  renderStart();
}
