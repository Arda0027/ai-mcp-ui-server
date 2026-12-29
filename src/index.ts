import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createAiMcpUiServer } from "./server.js";
import { StateStore } from "./store/state.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

interface CliOptions {
  httpMode: boolean;
  port: number;
  dataDir?: string;
}

function parseCliArgs(argv: string[]): CliOptions {
  let httpMode = false;
  let port = Number(process.env.PORT || 3001);
  let dataDir: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--http") {
      httpMode = true;
    } else if (arg === "--port" && argv[i + 1]) {
      port = Number(argv[++i]);
    } else if (arg.startsWith("--port=")) {
      port = Number(arg.split("=")[1]);
    } else if ((arg === "--data_dir" || arg === "--data-dir") && argv[i + 1]) {
      dataDir = argv[++i];
    } else if (arg.startsWith("--data_dir=") || arg.startsWith("--data-dir=")) {
      dataDir = arg.slice(arg.indexOf("=") + 1);
    }
  }

  return { httpMode, port, dataDir };
}

async function startStdio(dataDir?: string): Promise<void> {
  const { server } = createAiMcpUiServer({ dataDir });
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Stdio modunda stdout protokol mesajlarına ayrıldığı için loglar yalnızca stderr'a yazılır.
  console.error("[ai-mcp-ui-server] Stdio modunda başlatıldı ve istemci bağlantısına hazır.");
}

async function startStreamableHttp(port: number, dataDir?: string): Promise<void> {
  const sharedStore = new StateStore(dataDir);

  const httpServer = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

    // CORS başlıkları (uzak web istemcileri için)
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, mcp-session-id");

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    if (url.pathname === "/health") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ status: "ok", server: "ai-mcp-ui-server" }));
      return;
    }

    if (url.pathname === "/preview") {
      const uiPath = path.resolve(__dirname, "ui", "app.html");
      if (fs.existsSync(uiPath)) {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(fs.readFileSync(uiPath, "utf8"));
      } else {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Önce 'npm run build' komutunu çalıştırın.");
      }
      return;
    }

    if (url.pathname === "/mcp") {
      const { server } = createAiMcpUiServer({ store: sharedStore });
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
      });
      res.on("close", () => {
        void transport.close();
        void server.close();
      });
      await server.connect(transport);
      await transport.handleRequest(req, res);
      return;
    }

    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(
      JSON.stringify(
        {
          name: "ai-mcp-ui-server",
          endpoints: {
            mcp: `http://localhost:${port}/mcp`,
            preview: `http://localhost:${port}/preview`,
            health: `http://localhost:${port}/health`,
          },
        },
        null,
        2
      )
    );
  });

  httpServer.listen(port, () => {
    console.error(`[ai-mcp-ui-server] Streamable HTTP aktif: http://localhost:${port}/mcp`);
    console.error(`[ai-mcp-ui-server] Arayüz Önizleme:     http://localhost:${port}/preview`);
  });
}

const opts = parseCliArgs(process.argv.slice(2));
if (opts.httpMode) {
  void startStreamableHttp(opts.port, opts.dataDir);
} else {
  void startStdio(opts.dataDir);
}
