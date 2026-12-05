// SPARKCHAIN missions: one 90-second run is three chapters with goals the
// player can chase. Completing a mission banks bonus seconds, so the run
// rewards planning (a long word here, a double spark there) instead of
// only typing fast. The daily target is the same for everyone that day.

export const MISSION_TIME_BONUS = 8;

// Deterministic per-day target between 720 and 960 points: reachable in
// a focused 90-second run, but only with missions and an overdrive or two.
export function dailyTargetForSeed(seed) {
  const hashed = (seed * 2654435761) >>> 0;
  return 720 + (hashed % 5) * 60;
}

export function createMissions(target) {
  return [
    {
      id: "ignite",
      chapter: 1,
      title: "Ignite",
      detail: "Chain 4 words",
      goal: 4,
      progress: 0,
      done: false,
    },
    {
      id: "forge-long",
      chapter: 2,
      title: "Forge · Long word",
      detail: "Play a 7+ letter word",
      goal: 1,
      progress: 0,
      done: false,
    },
    {
      id: "forge-double",
      chapter: 2,
      title: "Forge · Double spark",
      detail: "Use the spark twice in one word",
      goal: 1,
      progress: 0,
      done: false,
    },
    {
      id: "overdrive-target",
      chapter: 3,
      title: "Beat the daily target",
      detail: `Reach ${target} points`,
      goal: target,
      progress: 0,
      done: false,
    },
  ];
}

export function currentChapter(state) {
  const next = state.missions.find((m) => !m.done);
  return next ? next.chapter : 3;
}

export function chapterName(chapter) {
  if (chapter === 1) return "Chapter 1 · Ignite";
  if (chapter === 2) return "Chapter 2 · Forge";
  return "Chapter 3 · Overdrive";
}

// Update mission progress after an accepted word. Returns the missions
// completed by this word so the engine can bank their time bonus and the
// UI can celebrate them.
export function updateMissionsAfterWord(state, word, breakdown) {
  const completed = [];
  const wordsPlayed = state.chain.length - 1;

  for (const mission of state.missions) {
    if (mission.done) continue;
    if (mission.id === "ignite") mission.progress = Math.min(wordsPlayed, mission.goal);
    if (mission.id === "forge-long" && word.length >= 7) mission.progress = 1;
    if (mission.id === "forge-double" && breakdown.sparkUses >= 2) mission.progress = 1;
    if (mission.id === "overdrive-target") mission.progress = Math.min(state.score, mission.goal);

    if (mission.progress >= mission.goal) {
      mission.done = true;
      completed.push(mission);
    }
  }
  return completed;
}

export function missionsDone(state) {
  return state.missions.filter((m) => m.done).length;
}

// End-of-run grade: S needs the target AND every mission, so a perfect
// run is a planning achievement, not just a fast one.
export function gradeForRun(state) {
  const target = state.target;
  const allMissions = state.missions.every((m) => m.done);
  if (state.score >= target && allMissions) return { grade: "S", label: "Chain Master" };
  if (state.score >= target) return { grade: "A", label: "Spark Virtuoso" };
  if (state.score >= target * 0.75) return { grade: "B", label: "Chain Builder" };
  if (state.score >= target * 0.5) return { grade: "C", label: "Wordsmith" };
  if (state.chain.length - 1 >= 5) return { grade: "D", label: "Spark Chaser" };
  return { grade: "D", label: "Spark Novice" };
}
