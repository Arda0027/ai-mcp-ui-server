import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  registerAppResource,
  registerAppTool,
  RESOURCE_MIME_TYPE,
} from "@modelcontextprotocol/ext-apps/server";
import type { StateStore } from "../store/state.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const DASHBOARD_RESOURCE_URI = "ui://ai-hub/dashboard.html";

function resolveUiHtmlPath(): string {
  if (process.env.AI_HUB_APP_HTML) {
    return path.resolve(process.env.AI_HUB_APP_HTML);
  }
  // Works both when running from dist/index.js (dist/ui/app.html) and src/tools/uiTools.ts (../../dist/ui/app.html)
  const fromDist = path.resolve(__dirname, "ui", "app.html");
  if (fs.existsSync(fromDist)) {
    return fromDist;
  }
  return path.resolve(__dirname, "..", "..", "dist", "ui", "app.html");
}

/**
 * Etkileşimli MCP-UI (MCP Apps) kaynaklarını ve araçlarını kaydeder.
 * - Görsel arayüz döndüren araçlar: open_ai_dashboard, render_data_chart
 * - Arayüz içi etkileşim araçları (app-only): app_refresh_state, app_create_task, vb.
 */
export function registerUiTools(server: McpServer, store: StateStore): void {
  // 1. Tek dosya HTML arayüz kaynağını ui:// şemasıyla kaydet
  registerAppResource(
    server,
    "AI Kontrol Merkezi Arayüzü",
    DASHBOARD_RESOURCE_URI,
    {
      description: "Görevler, AI bellek notları, sistem telemetrisi ve etkileşimli grafikler için MCP-UI arayüzü",
      _meta: {
        ui: {
          prefersBorder: false,
        },
      },
    },
    async () => {
      const htmlPath = resolveUiHtmlPath();
      const htmlText = fs.readFileSync(htmlPath, "utf8");
      return {
        contents: [
          {
            uri: DASHBOARD_RESOURCE_URI,
            mimeType: RESOURCE_MIME_TYPE,
            text: htmlText,
            _meta: {
              ui: {
                prefersBorder: false,
              },
            },
          },
        ],
      };
    }
  );

  // 2. Ana Kontrol Paneli Aracı (Sohbet içi + Yan Panel "+" menüsü + Sol Kenar Çubuğu)
  // Not: Yan panel ve global giriş noktaları aracı {} ile çağırdığından tüm parametreler isteğe bağlıdır.
  registerAppTool(
    server,
    "open_ai_dashboard",
    {
      title: "AI Kontrol Paneli",
      description:
        "Görev panosunu, AI bellek notlarını, canlı sistem durumunu ve grafikleri içeren etkileşimli MCP-UI kontrol panelini açar.",
      inputSchema: {
        tab: z
          .enum(["overview", "tasks", "notes", "charts"])
          .optional()
          .describe("Açılışta aktif olacak sekme (varsayılan: overview)"),
      },
      _meta: {
        ui: {
          resourceUri: DASHBOARD_RESOURCE_URI,
          visibility: ["model", "app"],
        },
        "com.google.antigravity/ui": {
          entrypoints: [
            { type: "aux_pane", title: "AI Kontrol Paneli" },
            { type: "global", title: "AI Kontrol Paneli" },
          ],
        },
      },
    },
    async (args) => {
      const snapshot = store.getSnapshot(args.tab ?? "overview");
      const summaryText = `AI Kontrol Paneli açıldı (${snapshot.activeTab}). Toplam ${snapshot.counts.totalTasks} görev (${snapshot.counts.todo} yapılacak, ${snapshot.counts.inProgress} sürüyor, ${snapshot.counts.done} tamamlandı), ${snapshot.counts.totalNotes} not ve %${snapshot.system.usedMemoryPercent} RAM kullanımı mevcut.`;

      return {
        content: [{ type: "text", text: summaryText }],
        structuredContent: snapshot as unknown as Record<string, unknown>,
      };
    }
  );

  // 3. Sohbet İçi Etkileşimli Grafik Çizim Aracı (Inline MCP-UI Widget)
  registerAppTool(
    server,
    "render_data_chart",
    {
      title: "Etkileşimli Grafik Çiz",
      description:
        "Verilen veri serisini sohbetin içinde etkileşimli sütun (bar), çizgi (line) veya halka (donut) grafiği olarak görselleştirir.",
      inputSchema: {
        title: z.string().describe("Grafik başlığı"),
        chartType: z
          .enum(["bar", "line", "donut"])
          .optional()
          .describe("Grafik görünüm türü (varsayılan: bar)"),
        unit: z.string().optional().describe("Değer birimi (ör. TL, adet, ms, %)"),
        summary: z.string().optional().describe("Grafik alt başlığı veya kısa açıklaması"),
        series: z
          .array(
            z.object({
              label: z.string().describe("Kategori veya zaman etiketi"),
              value: z.number().describe("Sayısal değer"),
              color: z.string().optional().describe("İsteğe bağlı HEX renk kodu (ör. #6366f1)"),
            })
          )
          .min(1)
          .describe("Görselleştirilecek veri noktaları"),
      },
      _meta: {
        ui: {
          resourceUri: DASHBOARD_RESOURCE_URI,
          visibility: ["model", "app"],
        },
      },
    },
    async (args) => {
      const savedChart = store.saveChart({
        title: args.title,
        chartType: args.chartType ?? "bar",
        unit: args.unit,
        summary: args.summary,
        series: args.series,
      });

      const total = savedChart.series.reduce((acc, s) => acc + s.value, 0);
      return {
        content: [
          {
            type: "text",
            text: `"${savedChart.title}" (${savedChart.chartType}) grafiği oluşturuldu (${savedChart.series.length} veri noktası, toplam: ${total}${savedChart.unit ? ` ${savedChart.unit}` : ""}).`,
          },
        ],
        structuredContent: {
          viewType: "chart",
          chart: savedChart,
        },
      };
    }
  );

  // --- Sadece Arayüzün (UI) Çağırabileceği Yardımcı Araçlar (visibility: ["app"]) ---
  // Bu araçlar yapay zekanın araç listesini kalabalıklaştırmaz; yalnızca UI içindeki butonlar tarafından çağrılır.

  const appOnlyMeta = {
    ui: {
      resourceUri: DASHBOARD_RESOURCE_URI,
      visibility: ["app" as const],
    },
  };

  const tabField = z
    .enum(["overview", "tasks", "notes", "charts"])
    .optional()
    .describe("Dönüşte korunacak sekme");

  registerAppTool(
    server,
    "app_refresh_state",
    {
      description: "Arayüz verilerini yeniler",
      inputSchema: { activeTab: tabField },
      _meta: appOnlyMeta,
    },
    async ({ activeTab }) => {
      const snapshot = store.getSnapshot(activeTab ?? "overview");
      return {
        content: [{ type: "text", text: "ok" }],
        structuredContent: snapshot as unknown as Record<string, unknown>,
      };
    }
  );

  registerAppTool(
    server,
    "app_create_task",
    {
      description: "Arayüz üzerinden yeni görev ekler",
      inputSchema: {
        title: z.string(),
        description: z.string().optional(),
        priority: z.enum(["low", "medium", "high"]).optional(),
        tag: z.string().optional(),
        activeTab: tabField,
      },
      _meta: appOnlyMeta,
    },
    async (args) => {
      store.createTask({
        title: args.title,
        description: args.description,
        priority: args.priority,
        tag: args.tag,
      });
      const snapshot = store.getSnapshot(args.activeTab ?? "tasks");
      return {
        content: [{ type: "text", text: "created" }],
        structuredContent: snapshot as unknown as Record<string, unknown>,
      };
    }
  );

  registerAppTool(
    server,
    "app_toggle_task",
    {
      description: "Arayüz üzerinden görev durumunu sıradaki aşamaya geçirir",
      inputSchema: {
        id: z.string(),
        activeTab: tabField,
      },
      _meta: appOnlyMeta,
    },
    async ({ id, activeTab }) => {
      store.cycleTaskStatus(id);
      const snapshot = store.getSnapshot(activeTab ?? "tasks");
      return {
        content: [{ type: "text", text: "toggled" }],
        structuredContent: snapshot as unknown as Record<string, unknown>,
      };
    }
  );

  registerAppTool(
    server,
    "app_delete_task",
    {
      description: "Arayüz üzerinden görevi siler",
      inputSchema: {
        id: z.string(),
        activeTab: tabField,
      },
      _meta: appOnlyMeta,
    },
    async ({ id, activeTab }) => {
      store.deleteTask(id);
      const snapshot = store.getSnapshot(activeTab ?? "tasks");
      return {
        content: [{ type: "text", text: "deleted" }],
        structuredContent: snapshot as unknown as Record<string, unknown>,
      };
    }
  );

  registerAppTool(
    server,
    "app_save_note",
    {
      description: "Arayüz üzerinden yeni not kaydeder",
      inputSchema: {
        title: z.string(),
        content: z.string(),
        category: z.string().optional(),
        activeTab: tabField,
      },
      _meta: appOnlyMeta,
    },
    async (args) => {
      store.saveNote({
        title: args.title,
        content: args.content,
        category: args.category,
      });
      const snapshot = store.getSnapshot(args.activeTab ?? "notes");
      return {
        content: [{ type: "text", text: "saved" }],
        structuredContent: snapshot as unknown as Record<string, unknown>,
      };
    }
  );

  registerAppTool(
    server,
    "app_delete_note",
    {
      description: "Arayüz üzerinden not siler",
      inputSchema: {
        id: z.string(),
        activeTab: tabField,
      },
      _meta: appOnlyMeta,
    },
    async ({ id, activeTab }) => {
      store.deleteNote(id);
      const snapshot = store.getSnapshot(activeTab ?? "notes");
      return {
        content: [{ type: "text", text: "deleted" }],
        structuredContent: snapshot as unknown as Record<string, unknown>,
      };
    }
  );
}
