/** An ISO date string, YYYY-MM-DD. */
export type IsoDate = string;

/** A single day's health metrics, normalised across providers. */
export interface DailyMetrics {
  date: IsoDate;
  /** Wellness score 0-100, derived from HRV vs 30-day baseline. Null until baseline exists. */
  readiness: number | null;
  /** Overnight HRV average (SDNN), milliseconds — from Apple Health. */
  hrv: number | null;
  /** Resting heart rate, bpm — from Apple Health. */
  rhr: number | null;
  sleepMinutes: number | null;
  /** Sleep quality score, 0-100, if available. */
  sleepScore: number | null;
  /** Active energy burned, kcal — from Apple Health. */
  activeCalories: number | null;
  steps: number | null;
  /** Training strain proxy — total lifted volume (kg) for the day, from Hevy. */
  strain: number | null;
  /** Provider payload, untouched, for the agent and audits. */
  raw: unknown;
}

export interface Activity {
  id: string;
  date: IsoDate;
  type: string;
  durationMinutes: number;
  distanceMeters: number | null;
  averageHr: number | null;
  name: string;
}

export interface WorkoutSet {
  index: number;
  setType: string;
  weightKg: number | null;
  reps: number | null;
  rpe: number | null;
}

export interface WorkoutExercise {
  title: string;
  sets: WorkoutSet[];
}

/** A full Hevy workout session with per-set detail. */
export interface WorkoutSession {
  id: string;
  date: IsoDate;
  title: string;
  durationMinutes: number;
  exercises: WorkoutExercise[];
}

export interface TrainingLoad {
  date: IsoDate;
  /** Chronic training load (fitness). */
  ctl: number | null;
  /** Acute training load (fatigue). */
  atl: number | null;
  /** Training stress balance (form). */
  tsb: number | null;
}

/** Result of a freshness check against the provider. */
export interface DataFreshness {
  /** Timestamp of the most recent record the provider has for `date`. */
  latestRecordAt: Date | null;
  /** True when last night's sleep + this morning's metrics are present. */
  isFresh: boolean;
}

export type MemorySource = "derived" | "user";
export type MemoryStatus = "pending" | "confirmed" | "dismissed";

export interface AgentMemory {
  id: string;
  fact: string;
  confidence: number;
  source: MemorySource;
  status: MemoryStatus;
  confirmedAt: Date | null;
  dismissedAt: Date | null;
  createdAt: Date;
}

/** A proposed memory, before it is written to the DB. */
export interface ProposedMemory {
  fact: string;
  confidence: number;
  source: MemorySource;
}

/** The shape Claude must return from a daily reasoning call. */
export interface ReasoningResult {
  readiness: number | null;
  /** The terse plan line, e.g. "Today: light. Z2 only." */
  plan: string;
  /** The full reasoning chain, shown behind "Tap for why". */
  reasoning: string[];
  newMemories: ProposedMemory[];
}
