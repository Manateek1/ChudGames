import { parseBest } from "../../games/apex/race";
import type { GameStats, ProgressState } from "../../types/arcade";
import { defaultProgress, PROGRESS_KEY } from "../storage";

const noStats: GameStats = { plays: 0, wins: 0, totalScore: 0, bestCombo: 0, bestTile: 0, longestRun: 0 };
const parseProgress = (raw: string | null): ProgressState =>
  raw ? { ...defaultProgress, ...JSON.parse(raw) } : defaultProgress;

function mergeProgress(local: ProgressState, remote: ProgressState, base: ProgressState | null): ProgressState {
  // Only add progress earned after this device's last acknowledged upload. Guest imports
  // can be copies of existing progress, so they use the larger counter when no base exists.
  const counter = (a: number, b: number, previous: number) =>
    base ? b + Math.max(0, a - previous) : Math.max(a, b);
  const highScores = { ...remote.highScores };
  for (const [id, scores] of Object.entries(local.highScores)) {
    const combined = { ...highScores[id] };
    for (const [difficulty, score] of Object.entries(scores)) {
      const level = difficulty as keyof typeof combined;
      combined[level] = Math.max(combined[level] ?? 0, score);
    }
    highScores[id] = combined;
  }
  const stats = { ...remote.stats };
  for (const [id, a] of Object.entries(local.stats)) {
    const b = stats[id] ?? noStats;
    const previous = base?.stats[id] ?? noStats;
    stats[id] = {
      plays: counter(a.plays, b.plays, previous.plays),
      wins: counter(a.wins, b.wins, previous.wins),
      totalScore: counter(a.totalScore, b.totalScore, previous.totalScore),
      bestCombo: Math.max(a.bestCombo, b.bestCombo),
      bestTile: Math.max(a.bestTile, b.bestTile),
      longestRun: Math.max(a.longestRun, b.longestRun),
    };
  }
  const dailyBest = { ...remote.dailyBest };
  for (const [date, best] of Object.entries(local.dailyBest)) {
    if (!dailyBest[date] || best.score > dailyBest[date].score) dailyBest[date] = best;
  }
  return {
    highScores, stats, dailyBest,
    tutorialsSeen: { ...remote.tutorialsSeen, ...local.tutorialsSeen },
    achievements: [...new Set([...remote.achievements, ...local.achievements])],
    ebtBucks: counter(local.ebtBucks, remote.ebtBucks, base?.ebtBucks ?? 0),
  };
}

export function combineSave(key: string, local: string, remote: string, base?: string) {
  if (local === remote && !(key === PROGRESS_KEY && base)) return remote;
  if (key.startsWith("apex:best:")) {
    const a = parseBest(local), b = parseBest(remote);
    return a && (!b || a.time < b.time) ? local : remote;
  }
  if (key === PROGRESS_KEY) {
    return JSON.stringify(mergeProgress(parseProgress(local), parseProgress(remote), base ? parseProgress(base) : null));
  }
  return local;
}
