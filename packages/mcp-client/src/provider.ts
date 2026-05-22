import type {
  Activity,
  DailyMetrics,
  DataFreshness,
  IsoDate,
  TrainingLoad,
} from "@meteor/shared";

export interface HealthProvider {
  listRecordTypes(): Promise<string[]>;
  getDailyMetrics(date: IsoDate): Promise<DailyMetrics>;
  getActivities(from: IsoDate, to: IsoDate): Promise<Activity[]>;
  getTrainingLoad(date: IsoDate): Promise<TrainingLoad>;
  getDataFreshness(date: IsoDate): Promise<DataFreshness>;
  /** Range of daily metrics, inclusive, oldest first. */
  getMetricsRange(from: IsoDate, to: IsoDate): Promise<DailyMetrics[]>;
}

/** HKIdentifier strings used by the Apple Health MCP DuckDB tools. */
export const APPLE_HEALTH_RECORD_TYPES = {
  sleep: "HKCategoryTypeIdentifierSleepAnalysis",
  hrv: "HKQuantityTypeIdentifierHeartRateVariabilitySDNN",
  rhr: "HKQuantityTypeIdentifierRestingHeartRate",
  steps: "HKQuantityTypeIdentifierStepCount",
  activeCalories: "HKQuantityTypeIdentifierActiveEnergyBurned",
  heartRate: "HKQuantityTypeIdentifierHeartRate",
} as const;
