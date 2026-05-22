import {
  db,
  dailySnapshots,
  getSnapshotsBetween,
  plans,
  upsertActivities,
  type DailySnapshotRow,
} from "@meteor/db";
import { AppleHealthProvider, HevyProvider } from "@meteor/mcp-client";
import type {
  AgentMemory,
  DailyMetrics,
  IsoDate,
  ReasoningResult,
  WorkoutSession,
} from "@meteor/shared";
import { reasonWithClaude } from "./anthropic.js";
import { waitForFreshData } from "./freshness.js";
import {
  loadConfirmedMemories,
  loadDismissedMemories,
  persistProposedMemories,
} from "./memory.js";
import type { PromptContext } from "./prompt.js";

export interface DailyReasoningOutput extends ReasoningResult {
  date: IsoDate;
  persistedMemories: AgentMemory[];
}

export interface RunOptions {
  waitForFresh?: boolean;
}

function shiftDate(date: IsoDate, days: number): IsoDate {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function snapshotToMetrics(row: DailySnapshotRow): DailyMetrics {
  return {
    date: row.date,
    readiness: row.readiness,
    hrv: row.hrv,
    rhr: row.rhr,
    sleepMinutes: row.sleepMinutes,
    sleepScore: row.sleepScore,
    activeCalories: row.activeCalories,
    steps: row.steps,
    strain: row.strain,
    raw: row.rawJson,
  };
}

/**
 * The daily reasoning loop. Pulls Apple Health context and recent Hevy workouts,
 * loads agent memory, asks Claude for today's plan, and persists everything.
 */
export async function runDailyReasoning(
  date: IsoDate,
  opts: RunOptions = {},
): Promise<DailyReasoningOutput> {
  const [appleHealth, hevy] = await Promise.all([
    AppleHealthProvider.connect(),
    HevyProvider.connect(),
  ]);

  try {
    if (opts.waitForFresh) {
      const outcome = await waitForFreshData(appleHealth, date, (m) =>
        console.log(`waiting for Apple Health sync… ${m}m elapsed`),
      );
      if (outcome.timedOut) {
        console.warn(
          `freshness window expired after ${outcome.waitedMinutes}m — reasoning on best-available data`,
        );
      }
    }

    const [today, history, recentWorkouts, confirmed, dismissed] = await Promise.all([
      appleHealth.getDailyMetrics(date),
      getSnapshotsBetween(shiftDate(date, -90), shiftDate(date, -1)),
      hevy.getRecentWorkouts(date, 7),
      loadConfirmedMemories(),
      loadDismissedMemories(),
    ]);

    const series: DailyMetrics[] = [...history.map(snapshotToMetrics), today];

    const ctx: PromptContext = {
      date,
      today,
      last7: series.slice(-7),
      last30: series.slice(-30),
      last90: series,
      recentWorkouts,
      confirmed,
      dismissed,
    };

    const result = await reasonWithClaude(ctx);

    await persistSnapshot(date, today, result);
    await persistPlan(date, result);
    await persistWorkoutActivities(hevy, date);
    const persistedMemories = await persistProposedMemories(result.newMemories);

    return { date, ...result, persistedMemories };
  } finally {
    await Promise.all([appleHealth.close(), hevy.close()]);
  }
}

async function persistSnapshot(
  date: IsoDate,
  today: DailyMetrics,
  result: ReasoningResult,
): Promise<void> {
  const values = {
    date,
    readiness: result.readiness,
    activeCalories: today.activeCalories,
    hrv: today.hrv,
    rhr: today.rhr,
    sleepMinutes: today.sleepMinutes,
    sleepScore: today.sleepScore,
    strain: today.strain,
    steps: today.steps,
    rawJson: today.raw as object,
  };
  await db
    .insert(dailySnapshots)
    .values(values)
    .onConflictDoUpdate({ target: dailySnapshots.date, set: values });
}

async function persistWorkoutActivities(
  hevy: HevyProvider,
  date: IsoDate,
): Promise<void> {
  const activities = await hevy.getActivities(shiftDate(date, -2), date);
  await upsertActivities(
    activities.map((a) => ({
      id: a.id,
      date: a.date,
      type: a.type,
      name: a.name,
      durationMinutes: a.durationMinutes,
      distanceMeters: a.distanceMeters,
      averageHr: a.averageHr,
      rawJson: a as object,
    })),
  );
}

async function persistPlan(date: IsoDate, result: ReasoningResult): Promise<void> {
  const values = {
    date,
    planText: result.plan,
    reasoningChain: result.reasoning,
  };
  await db
    .insert(plans)
    .values(values)
    .onConflictDoUpdate({
      target: plans.date,
      set: { planText: values.planText, reasoningChain: values.reasoningChain },
    });
}
