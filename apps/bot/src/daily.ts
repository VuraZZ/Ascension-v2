import type { Bot } from "grammy";
import { runDailyReasoning } from "@meteor/agent";
import { todayIso } from "./config.js";
import { sendMorningBrief } from "./brief.js";

/** The morning job: run reasoning then send the brief. */
export async function runDailyJob(bot: Bot, date = todayIso()): Promise<void> {
  console.log(`[daily] starting job for ${date}`);
  await runDailyReasoning(date);
  await sendMorningBrief(bot, date);
  console.log(`[daily] job complete for ${date}`);
}
