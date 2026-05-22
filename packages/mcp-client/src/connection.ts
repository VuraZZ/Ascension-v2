import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

/** Connects to the apple-health-mcp sidecar via Streamable HTTP. */
export async function connectAppleHealthMcp(): Promise<Client> {
  const url = process.env.APPLE_HEALTH_MCP_URL ?? "http://apple-health-mcp:8080/mcp";
  const client = new Client({ name: "meteor-health", version: "0.1.0" });
  const transport = new StreamableHTTPClientTransport(new URL(url));
  await client.connect(transport);
  return client;
}

/** Connects to hevy-mcp via stdio (spawns `npx -y hevy-mcp`). */
export async function connectHevyMcp(): Promise<Client> {
  const client = new Client({ name: "meteor-health", version: "0.1.0" });
  const transport = new StdioClientTransport({
    command: "npx",
    args: ["-y", "hevy-mcp"],
    env: {
      ...process.env,
      HEVY_API_KEY: process.env.HEVY_API_KEY ?? "",
    } as Record<string, string>,
  });
  await client.connect(transport);
  return client;
}
