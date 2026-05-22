import { AppleHealthProvider } from "./apple-health.js";
import { HevyProvider } from "./hevy.js";

async function main() {
  const date = process.argv[2] ?? new Date().toISOString().slice(0, 10);

  console.log("connecting to apple-health-mcp…");
  const appleHealth = await AppleHealthProvider.connect();
  const types = await appleHealth.listRecordTypes();
  console.log(`\n${types.length} record types:`);
  for (const t of types.sort()) console.log(`  - ${t}`);
  console.log(`\nsample getDailyMetrics(${date}):`);
  const metrics = await appleHealth.getDailyMetrics(date);
  console.log(JSON.stringify({ ...metrics, raw: "[omitted]" }, null, 2));
  await appleHealth.close();

  console.log("\nconnecting to hevy-mcp…");
  const hevy = await HevyProvider.connect();
  console.log(`\nrecent workouts (last 7 days from ${date}):`);
  const workouts = await hevy.getRecentWorkouts(date, 7);
  console.log(JSON.stringify(workouts, null, 2));
  await hevy.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
