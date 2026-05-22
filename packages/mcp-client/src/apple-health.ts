import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type {
  Activity,
  DailyMetrics,
  DataFreshness,
  IsoDate,
  TrainingLoad,
} from "@meteor/shared";
import { connectAppleHealthMcp } from "./connection.js";
import { APPLE_HEALTH_RECORD_TYPES, type HealthProvider } from "./provider.js";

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

function num(obj: unknown, ...keys: string[]): number | null {
  if (typeof obj !== "object" || obj === null) return null;
  const record = obj as Record<string, unknown>;
  for (const key of keys) {
    const v = record[key];
    if (typeof v === "number" && !Number.isNaN(v)) return v;
  }
  return null;
}

export class AppleHealthProvider implements HealthProvider {
  private constructor(private readonly client: Client) {}

  static async connect(): Promise<AppleHealthProvider> {
    const client = await connectAppleHealthMcp();
    return new AppleHealthProvider(client);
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

  async listRecordTypes(): Promise<string[]> {
    return Object.values(APPLE_HEALTH_RECORD_TYPES);
  }

  async getDailyMetrics(date: IsoDate): Promise<DailyMetrics> {
    const nextDay = offsetDate(date, 1);

    const [sleepRecords, hrvRecords, rhrRecords, stepsRecords, calRecords] =
      await Promise.all([
        this.tryCall("search_health_records_duckdb", {
          record_type: APPLE_HEALTH_RECORD_TYPES.sleep,
          date_from: date,
          date_to: nextDay,
        }),
        this.tryCall("search_health_records_duckdb", {
          record_type: APPLE_HEALTH_RECORD_TYPES.hrv,
          date_from: date,
          date_to: nextDay,
        }),
        this.tryCall("search_health_records_duckdb", {
          record_type: APPLE_HEALTH_RECORD_TYPES.rhr,
          date_from: date,
          date_to: nextDay,
        }),
        this.tryCall("search_health_records_duckdb", {
          record_type: APPLE_HEALTH_RECORD_TYPES.steps,
          date_from: date,
          date_to: nextDay,
        }),
        this.tryCall("search_health_records_duckdb", {
          record_type: APPLE_HEALTH_RECORD_TYPES.activeCalories,
          date_from: date,
          date_to: nextDay,
        }),
      ]);

    const raw = { sleepRecords, hrvRecords, rhrRecords, stepsRecords, calRecords };

    return {
      date,
      readiness: null,
      hrv: aggregateAvg(hrvRecords),
      rhr: aggregateMin(rhrRecords),
      sleepMinutes: aggregateSleepMinutes(sleepRecords),
      sleepScore: null,
      activeCalories: aggregateSum(calRecords),
      steps: aggregateSum(stepsRecords),
      strain: null,
      raw,
    };
  }

  async getMetricsRange(from: IsoDate, to: IsoDate): Promise<DailyMetrics[]> {
    const dates = enumerateDates(from, to);
    return Promise.all(dates.map((d) => this.getDailyMetrics(d)));
  }

  async getActivities(_from: IsoDate, _to: IsoDate): Promise<Activity[]> {
    return [];
  }

  async getTrainingLoad(date: IsoDate): Promise<TrainingLoad> {
    return { date, ctl: null, atl: null, tsb: null };
  }

  async getDataFreshness(date: IsoDate): Promise<DataFreshness> {
    const nextDay = offsetDate(date, 1);
    const hrv = await this.tryCall("search_health_records_duckdb", {
      record_type: APPLE_HEALTH_RECORD_TYPES.hrv,
      date_from: date,
      date_to: nextDay,
    });
    const records = Array.isArray(hrv) ? hrv : [];
    const isFresh = records.length > 0;
    return { latestRecordAt: isFresh ? new Date() : null, isFresh };
  }
}

function aggregateAvg(raw: unknown): number | null {
  const values = numericValues(raw);
  if (values.length === 0) return null;
  return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
}

function aggregateMin(raw: unknown): number | null {
  const values = numericValues(raw);
  if (values.length === 0) return null;
  return Math.round(Math.min(...values));
}

function aggregateSum(raw: unknown): number | null {
  const values = numericValues(raw);
  if (values.length === 0) return null;
  return Math.round(values.reduce((a, b) => a + b, 0));
}

function numericValues(raw: unknown): number[] {
  const list = Array.isArray(raw) ? raw : [];
  return list
    .map((r) => num(r, "value", "quantity", "value_sum", "avg_value"))
    .filter((v): v is number => v !== null);
}

/** Sums actual sleep minutes from Apple Health sleep analysis records. */
function aggregateSleepMinutes(raw: unknown): number | null {
  const list = Array.isArray(raw) ? raw : [];
  const ASLEEP = new Set(["AsleepCore", "AsleepDeep", "AsleepREM", "2", "3", "4"]);
  let totalMinutes = 0;
  let found = false;

  for (const r of list) {
    const record = r as Record<string, unknown>;
    const val = String(record.value ?? record.category_value ?? record.quantity ?? "");
    if (!ASLEEP.has(val)) continue;
    const start = String(record.start_date ?? record.startDate ?? "");
    const end = String(record.end_date ?? record.endDate ?? "");
    if (!start || !end) continue;
    const mins = (new Date(end).getTime() - new Date(start).getTime()) / 60_000;
    if (mins > 0) {
      totalMinutes += mins;
      found = true;
    }
  }
  return found ? Math.round(totalMinutes) : null;
}

function offsetDate(date: IsoDate, days: number): IsoDate {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function enumerateDates(from: IsoDate, to: IsoDate): IsoDate[] {
  const out: IsoDate[] = [];
  const cur = new Date(from + "T00:00:00Z");
  const end = new Date(to + "T00:00:00Z");
  while (cur <= end) {
    out.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}
