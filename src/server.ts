import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StateStore } from "./store/state.js";
import { registerBackgroundTools } from "./tools/backgroundTools.js";
import { registerUiTools } from "./tools/uiTools.js";
import { registerStarterPrompts } from "./prompts/starterPrompts.js";

export interface CreateServerOptions {
  store?: StateStore;
  dataDir?: string;
}

/**
 * Hem arka plan MCP araçlarını hem de etkileşimli MCP-UI (MCP Apps) bileşenlerini
 * barındıran sunucu örneğini oluşturur.
 */
export function createAiMcpUiServer(options: CreateServerOptions = {}): {
  server: McpServer;
  store: StateStore;
} {
  const store = options.store ?? new StateStore(options.dataDir);

  const server = new McpServer(
    {
      name: "ai-mcp-ui-server",
      version: "1.0.0",
    },
    {
      capabilities: {
        tools: {},
        resources: {},
        prompts: {},
      },
    }
  );

  registerBackgroundTools(server, store);
  registerUiTools(server, store);
  registerStarterPrompts(server);

  return { server, store };
}
