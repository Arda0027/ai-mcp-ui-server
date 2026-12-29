import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { StateStore } from "../store/state.js";

/**
 * Sadece yapay zeka modelinin arka planda çağıracağı standart MCP araçları.
 * Yeni API, veritabanı veya dosya sistemi araçlarınızı bu dosyaya ekleyebilirsiniz.
 */
export function registerBackgroundTools(server: McpServer, store: StateStore): void {
  // 1. Görev Yönetimi Aracı (CRUD)
  server.registerTool(
    "manage_tasks",
    {
      title: "Görevleri Yönet",
      description:
        "Görev listesini görüntüler, yeni görev ekler, görev durumunu günceller veya görev siler. Yapılan değişiklikler MCP-UI kontrol paneline anında yansır.",
      inputSchema: {
        action: z
          .enum(["list", "create", "update", "delete"])
          .describe("Yapılacak işlem türü"),
        id: z.string().optional().describe("Güncellenecek veya silinecek görev kimliği (ör. tsk-1)"),
        title: z.string().optional().describe("Görev başlığı (create/update için)"),
        description: z.string().optional().describe("Görev detayı"),
        status: z
          .enum(["todo", "in_progress", "done"])
          .optional()
          .describe("Görev durumu (list filtresi veya update için)"),
        priority: z
          .enum(["low", "medium", "high"])
          .optional()
          .describe("Öncelik seviyesi"),
        tag: z.string().optional().describe("Kategori etiketi"),
      },
    },
    async (args) => {
      if (args.action === "list") {
        const items = store.listTasks(args.status);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({ count: items.length, tasks: items }, null, 2),
            },
          ],
        };
      }

      if (args.action === "create") {
        if (!args.title?.trim()) {
          return {
            isError: true,
            content: [{ type: "text", text: "Yeni görev oluşturmak için 'title' alanı zorunludur." }],
          };
        }
        const created = store.createTask({
          title: args.title,
          description: args.description,
          priority: args.priority,
          tag: args.tag,
          status: args.status,
        });
        return {
          content: [
            {
              type: "text",
              text: `Görev oluşturuldu [${created.id}]: ${created.title} (${created.status})`,
            },
          ],
        };
      }

      if (args.action === "update") {
        if (!args.id) {
          return {
            isError: true,
            content: [{ type: "text", text: "Güncelleme için görev 'id' alanı zorunludur." }],
          };
        }
        const updated = store.updateTask(args.id, {
          title: args.title,
          description: args.description,
          status: args.status,
          priority: args.priority,
          tag: args.tag,
        });
        if (!updated) {
          return {
            isError: true,
            content: [{ type: "text", text: `Görev bulunamadı: ${args.id}` }],
          };
        }
        return {
          content: [
            {
              type: "text",
              text: `Görev güncellendi [${updated.id}]: ${updated.title} -> ${updated.status}`,
            },
          ],
        };
      }

      // delete
      if (!args.id) {
        return {
          isError: true,
          content: [{ type: "text", text: "Silme işlemi için görev 'id' alanı zorunludur." }],
        };
      }
      const deleted = store.deleteTask(args.id);
      return {
        isError: !deleted,
        content: [
          {
            type: "text",
            text: deleted ? `Görev silindi: ${args.id}` : `Görev bulunamadı: ${args.id}`,
          },
        ],
      };
    }
  );

  // 2. Kalıcı AI Bellek / Not Yönetimi Aracı
  server.registerTool(
    "manage_notes",
    {
      title: "AI Bellek Notlarını Yönet",
      description:
        "Yapay zekanın oturumlar arasında hatırlaması gereken proje notlarını listeler, arar, kaydeder veya siler.",
      inputSchema: {
        action: z.enum(["list", "search", "save", "delete"]).describe("İşlem türü"),
        id: z.string().optional().describe("Not kimliği (güncelleme veya silme için)"),
        query: z.string().optional().describe("Arama anahtar kelimesi (search için)"),
        title: z.string().optional().describe("Not başlığı (save için)"),
        content: z.string().optional().describe("Not içeriği (save için)"),
        category: z.string().optional().describe("Not kategorisi"),
        pinned: z.boolean().optional().describe("Sabitlenmiş mi?"),
      },
    },
    async (args) => {
      if (args.action === "list" || args.action === "search") {
        const notes = store.listNotes(args.action === "search" ? args.query : undefined);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({ count: notes.length, notes }, null, 2),
            },
          ],
        };
      }

      if (args.action === "save") {
        if (!args.title?.trim() || !args.content?.trim()) {
          return {
            isError: true,
            content: [
              { type: "text", text: "Not kaydetmek için 'title' ve 'content' alanları zorunludur." },
            ],
          };
        }
        const saved = store.saveNote({
          id: args.id,
          title: args.title,
          content: args.content,
          category: args.category,
          pinned: args.pinned,
        });
        return {
          content: [
            {
              type: "text",
              text: `Not kaydedildi [${saved.id}]: ${saved.title}`,
            },
          ],
        };
      }

      if (!args.id) {
        return {
          isError: true,
          content: [{ type: "text", text: "Not silmek için 'id' zorunludur." }],
        };
      }
      const ok = store.deleteNote(args.id);
      return {
        isError: !ok,
        content: [
          {
            type: "text",
            text: ok ? `Not silindi: ${args.id}` : `Not bulunamadı: ${args.id}`,
          },
        ],
      };
    }
  );

  // 3. Canlı Sistem Durumu ve Telemetri Aracı
  server.registerTool(
    "get_system_metrics",
    {
      title: "Sistem Telemetrisini Getir",
      description:
        "Çalışan makinenin anlık CPU, RAM kullanımı, işletim sistemi, çalışma süresi ve Node.js sürüm bilgilerini döndürür.",
      inputSchema: {},
    },
    async () => {
      const metrics = store.getSystemMetrics();
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(metrics, null, 2),
          },
        ],
      };
    }
  );

  // 4. Sayısal Veri Analiz Aracı
  server.registerTool(
    "analyze_dataset",
    {
      title: "Sayısal Veri Setini Analiz Et",
      description:
        "Verilen sayı dizisi üzerinde toplam, ortalama, medyan, standart sapma, min/maks ve eğilim (trend) analizi yapar.",
      inputSchema: {
        datasetName: z.string().optional().describe("Veri setinin adı"),
        values: z.array(z.number()).min(1).describe("Analiz edilecek sayısal değerler dizisi"),
      },
    },
    async ({ datasetName, values }) => {
      const count = values.length;
      const sum = values.reduce((a, b) => a + b, 0);
      const mean = sum / count;
      const sorted = [...values].sort((a, b) => a - b);
      const mid = Math.floor(count / 2);
      const median =
        count % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
      const variance =
        values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / count;
      const stdDev = Math.sqrt(variance);

      const first = values[0];
      const last = values[values.length - 1];
      const trend =
        count < 2
          ? "sabit"
          : last > first
          ? "yükseliş"
          : last < first
          ? "düşüş"
          : "yatay";

      const stats = {
        datasetName: datasetName || "Adsız Veri Seti",
        count,
        sum: Number(sum.toFixed(4)),
        mean: Number(mean.toFixed(4)),
        median: Number(median.toFixed(4)),
        min: sorted[0],
        max: sorted[count - 1],
        stdDev: Number(stdDev.toFixed(4)),
        trend,
      };

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(stats, null, 2),
          },
        ],
      };
    }
  );
}
