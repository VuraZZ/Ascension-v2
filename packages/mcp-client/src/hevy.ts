import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type {
  Activity,
  IsoDate,
  WorkoutExercise,
  WorkoutSession,
  WorkoutSet,
} from "@meteor/shared";
import { connectHevyMcp } from "./connection.js";

/** Shape returned by hevy-mcp's formatWorkout() — fields are camelCase after formatting. */
interface HevyFormattedWorkout {
  id?: string;
  title?: string;
  startTime?: string | number;
  endTime?: string | number;
  exercises?: HevyFormattedExercise[];
}

interface HevyFormattedExercise {
  name?: string;
  sets?: HevyFormattedSet[];
}

interface HevyFormattedSet {
  index?: number;
  type?: string;
  weight?: number | null;
  reps?: number | null;
  rpe?: number | null;
}

function parseToolResult(result: unknown): unknown {
  const content = (result as { content?: unknown[] })?.content ?? [];
  const textBlock = content.find(
    (c): c is { type: "text"; text: string } =>
      typeof c === "object" && c !== null && (c as { type?: string }).type === "text",
  );
  if (!textBlock) return null;
  try {
    return JSON.parse(textBlock.text);
  } catch {
    return textBlock.text;
  }
}

export class HevyProvider {
  private constructor(private readonly client: Client) {}

  static async connect(): Promise<HevyProvider> {
    const client = await connectHevyMcp();
    return new HevyProvider(client);
  }

  async close(): Promise<void> {
    await this.client.close();
  }

  private async tryCall(name: string, args: Record<string, unknown>): Promise<unknown> {
    try {
      const result = await this.client.callTool({ name, arguments: args });
      return parseToolResult(result);
    } catch {
      return null;
    }
  }

  /**
   * Returns workouts in [from, to] inclusive.
   * Paginates through results (max 10/page) until the page falls outside the range.
   */
  async getWorkoutsBetween(from: IsoDate, to: IsoDate): Promise<WorkoutSession[]> {
    const sessions: WorkoutSession[] = [];
    // Results are newest-to-oldest; stop when the oldest on a page predates `from`.
    for (let page = 1; page <= 20; page++) {
      const raw = await this.tryCall("get-workouts", { page, pageSize: 10 });
      const list: HevyFormattedWorkout[] = Array.isArray(raw) ? raw : [];
      if (list.length === 0) break;

      for (const w of list) {
        const session = parseWorkout(w);
        if (!session) continue;
        if (session.date > to) continue;
        if (session.date < from) return sessions; // past the window, stop
        sessions.push(session);
      }

      // If the last item on this page is still within range, there may be more
      const last = list[list.length - 1];
      const lastDate = dateFromTimestamp(last?.startTime);
      if (!lastDate || lastDate < from) break;
    }

    return sessions.sort((a, b) => a.date.localeCompare(b.date));
  }

  /** Most-recent `days` days of workouts up to and including `date`. */
  async getRecentWorkouts(date: IsoDate, days = 7): Promise<WorkoutSession[]> {
    const from = offsetDate(date, -(days - 1));
    return this.getWorkoutsBetween(from, date);
  }

  async getActivities(from: IsoDate, to: IsoDate): Promise<Activity[]> {
    const sessions = await this.getWorkoutsBetween(from, to);
    return sessions.map((s) => ({
      id: s.id,
      date: s.date,
      type: "strength",
      name: s.title,
      durationMinutes: s.durationMinutes,
      distanceMeters: null,
      averageHr: null,
    }));
  }
}

function dateFromTimestamp(ts: string | number | undefined): IsoDate | null {
  if (!ts) return null;
  return String(ts).slice(0, 10);
}

function parseWorkout(w: HevyFormattedWorkout): WorkoutSession | null {
  const date = dateFromTimestamp(w.startTime);
  if (!date || !w.id) return null;

  const startMs = new Date(String(w.startTime)).getTime();
  const endMs = new Date(String(w.endTime ?? w.startTime)).getTime();
  const durationMinutes = Math.max(0, Math.round((endMs - startMs) / 60_000));

  const exercises: WorkoutExercise[] = (w.exercises ?? []).map((e) => {
    const sets: WorkoutSet[] = (e.sets ?? []).map((s) => ({
      index: s.index ?? 0,
      setType: s.type ?? "normal",
      weightKg: s.weight ?? null,
      reps: s.reps ?? null,
      rpe: s.rpe ?? null,
    }));
    return { title: e.name ?? "Exercise", sets };
  });

  return {
    id: w.id,
    date,
    title: w.title ?? "Workout",
    durationMinutes,
    exercises,
  };
}

function offsetDate(date: IsoDate, days: number): IsoDate {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
